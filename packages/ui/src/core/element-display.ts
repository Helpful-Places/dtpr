import type { Category, Element, InstanceElement } from '@dtpr/api/schema'
import { extract } from './locale.js'
import { interpolate } from './interpolate.js'
import { HEXAGON_FALLBACK_DATA_URI } from './icons.js'
import type {
  ElementDisplay,
  ElementDisplayContextValue,
  ElementDisplayVariable,
  VariableType,
} from './types.js'

/**
 * Options for `deriveElementDisplay`.
 *
 *  - `fallbackLocale` overrides the default `'en'` fallback chain used
 *    when the requested locale has no entry.
 *  - `iconUrl` supplies the composed-icon URL (resolved externally — see
 *    the `/elements/:id/icon.svg` REST route or MCP `get_icon_url` tool).
 *    The element schema no longer carries an icon field; consumers that
 *    do not supply one get `HEXAGON_FALLBACK_DATA_URI` so tiles always
 *    render something.
 *  - `iconAlt` overrides the default alt text. Defaults to the resolved
 *    element title, which screen readers already hear adjacent to the
 *    icon in both `<DtprElement>` and `<DtprElementDetail>`.
 */
export interface DeriveElementDisplayOptions {
  fallbackLocale?: string
  iconUrl?: string
  // Optional dark-mode icon URL (e.g. the composed-icon `dark` variant
  // returned by `/elements/:id/icon.dark.svg` or MCP `get_icon_url`
  // with `variant: 'dark'`). Plumbed onto `ElementDisplay.icon.urlDark`
  // so `<DtprIcon>` can swap to it when the host is in dark mode.
  iconUrlDark?: string
  iconAlt?: string
  /**
   * The element's category. Required to populate `display.contextValue`
   * when the element doesn't carry its own context override and the
   * instance supplies a `context_type_id`. Optional: omitting it just
   * means no context tag is rendered.
   */
  category?: Category
}

/**
 * Merge an element definition with an optional datachain-instance
 * placement and a locale, yielding display-ready strings + variables
 * for the presentation layer. All localized fields (title, description)
 * are resolved via `extract`. Icons are resolved externally
 * — callers pass `options.iconUrl` (e.g. the URL returned by the REST
 * `/elements/:id/icon.svg` route) and fall back to
 * `HEXAGON_FALLBACK_DATA_URI` when none is supplied.
 *
 * `variables` merges the element's declared variables with the values
 * supplied by `instance`. Each entry preserves `required` from the
 * declaration; `value` is `''` when the instance does not provide one
 * (or when no instance is passed). `type` is drawn from the variable
 * declaration if present, defaulting to `'text'` — the current
 * `Variable` schema does not yet carry a `type` field, so this default
 * is the only code path exercised today.
 */
export function deriveElementDisplay(
  element: Element,
  instance: InstanceElement | undefined,
  locale: string,
  options: DeriveElementDisplayOptions = {},
): ElementDisplay {
  const fallbackLocale = options.fallbackLocale ?? 'en'

  const title = extract(element.title, locale, fallbackLocale)
  const rawDescription = extract(element.description, locale, fallbackLocale)
  const iconUrl =
    options.iconUrl && options.iconUrl.length > 0
      ? options.iconUrl
      : HEXAGON_FALLBACK_DATA_URI
  // No dark fallback — when the dark URL is omitted, <DtprIcon> stays on
  // the light url (or the hexagon fallback) in both modes. The hexagon
  // fallback's accent green reads on both light and dark surfaces.
  const iconUrlDark =
    options.iconUrlDark && options.iconUrlDark.length > 0
      ? options.iconUrlDark
      : undefined
  const iconAlt = options.iconAlt ?? title

  const instanceVarValues = new Map<string, string>()
  const instanceVariables = instance?.variables ?? []
  for (const v of instanceVariables) {
    // Variable values are LocaleValueArrays — pick the requested locale
    // with the same fallback chain used for title/description.
    instanceVarValues.set(v.id, extract(v.value, locale, fallbackLocale))
  }

  const variables: ElementDisplayVariable[] = (element.variables ?? []).map((decl) => {
    // `Variable` does not currently carry a `type` field on the schema;
    // default to 'text'. When the schema adds one, this is the place to
    // read it (declaration is source of truth).
    const declaredType = (decl as { type?: VariableType }).type
    return {
      id: decl.id,
      label: extract(decl.label, locale, fallbackLocale),
      value: instanceVarValues.get(decl.id) ?? '',
      type: declaredType ?? 'text',
      required: decl.required ?? false,
    }
  })

  const interpolationVars: Record<string, string> = {}
  for (const v of variables) {
    // Only resolve {{var}} when the caller actually supplied a value.
    // Missing values leave the placeholder literal so consumers can
    // warn / highlight / replace as needed (matches `interpolate` semantics).
    if (instanceVarValues.has(v.id)) {
      interpolationVars[v.id] = v.value
    }
  }
  const description = interpolate(rawDescription, interpolationVars)

  const contextValue = resolveContextValue(
    element,
    instance,
    options.category,
    locale,
    fallbackLocale,
  )

  return {
    title,
    description,
    icon: { url: iconUrl, urlDark: iconUrlDark, alt: iconAlt },
    variables,
    ...(contextValue ? { contextValue } : {}),
  }
}

/**
 * Resolve the selected context value into display-ready
 * `{ id, name, color }`. The element's own context overrides the
 * category's `element_context` (no merge), per `Element.context` semantics.
 * Returns `undefined` when no instance/no selection/no match.
 */
function resolveContextValue(
  element: Element,
  instance: InstanceElement | undefined,
  category: Category | undefined,
  locale: string,
  fallbackLocale: string,
): ElementDisplayContextValue | undefined {
  const selectedId = instance?.context_type_id
  if (!selectedId) return undefined
  const ctx = element.context ?? category?.element_context
  const value = ctx?.values.find((v) => v.id === selectedId)
  if (!value) return undefined
  const stem = ctx?.stem ? extract(ctx.stem, locale, fallbackLocale) : ''
  return {
    id: value.id,
    name: extract(value.name, locale, fallbackLocale),
    color: value.color,
    ...(value.color ? { textColor: readableTextColor(value.color) } : {}),
    ...(stem ? { stem } : {}),
  }
}

/**
 * Black or white, whichever reads on the given `#RRGGBB` fill. Same
 * 0.179 relative-luminance threshold the icon compositor uses for the
 * glyph, so a chip and its icon agree.
 */
export function readableTextColor(hex: string): '#000' | '#fff' {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex)
  if (!m) return '#fff'
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => {
    const c = parseInt(h, 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b >= 0.179 ? '#000' : '#fff'
}
