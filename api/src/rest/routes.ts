import { Hono, type Context } from 'hono'
import { ZodError } from 'zod'
import type { AppEnv } from '../app-types.ts'
import { composeIcon, type ComposeVariant } from '../icons/compositor.ts'
import { getShapeSvgFragment, SHAPES, type ShapeType } from '../icons/shapes.ts'
import { apiErrors } from '../middleware/errors.ts'
import { canonicalStringify } from '../resolver/canonical-stringify.ts'
import {
  normalizeCategoryLocales,
  normalizeDatachainTypeLocales,
  normalizeElementLocales,
  resolve,
  type SchemaContext,
} from '../resolver/resolve.ts'
import type { Category } from '../schema/category.ts'
import type { Element } from '../schema/element.ts'
import { DatachainInstanceSchema } from '../schema/datachain-instance.ts'
import { ResolvedDatachainInstanceSchema } from '../schema/datachain-instance-resolved.ts'
import {
  loadCategories,
  loadCategory,
  loadComposedIconSvg,
  loadDatachainType,
  loadElement,
  loadElements,
  loadManifest,
  loadSchemaIndex,
  loadSymbolSvg,
  loadTranslations,
  TRANSLATIONS_TTL_SECONDS,
  type LoadContext,
} from '../store/index.ts'
import { validateInstance, validateResolvedInstance } from '../validator/semantic.ts'
import type { CanonicalSchema, LoadCanonicalSchema } from '../validator/index.ts'
import {
  decodeCursor,
  paginate,
  parseLimitParam,
} from './pagination.ts'
import {
  deepFilterLocales,
  parseFieldsParam,
  parseLocalesParam,
  projectFields,
  setIconCacheHeaders,
  setVersionHeaders,
} from './responses.ts'
import { reorderByIds, searchElementIds } from './search.ts'
import {
  buildTranslationsPayload,
  DEFAULT_FLAG_STATUS,
  FLAG_STATUS_FILTERS,
  isFlagStatusFilter,
} from './translations.ts'
import { normalizeVersionParam, resolveKnownVersion } from './version-resolver.ts'

/**
 * Allowed shape names as a Set for O(1) validation. Derived from
 * `SHAPES` so adding a new shape primitive is a single-file change.
 */
const SHAPE_NAMES: ReadonlySet<string> = new Set(Object.keys(SHAPES))
const VALID_SHAPES: readonly string[] = Object.keys(SHAPES).sort()

/**
 * Path-parameter guard for ids (shape, symbol, element, variant).
 * Build-time Zod already enforces this, but the URL is untrusted
 * input — we must re-validate before passing a value to an R2 key
 * builder to prevent path traversal (`..%2Findex.svg`) or injection.
 */
const ID_REGEX = /^[a-zA-Z0-9_-]+$/

/**
 * Strip the `.svg` suffix from a Hono path param. Hono's default
 * router treats a segment like `:shape.svg` as a single param named
 * `shape.svg` because its param-label regex allows dots — so the
 * handler receives the raw `hexagon.svg` value and has to peel off
 * the extension itself. Returns `null` when the input doesn't carry
 * the expected `.svg` suffix so the handler can 404 cleanly.
 */
function stripSvgSuffix(raw: string): string | null {
  if (!raw.endsWith('.svg')) return null
  return raw.slice(0, -'.svg'.length)
}

/** Consistent 404 body for a path that didn't carry the `.svg` suffix. */
function notFoundSvgRoute(raw: string) {
  return apiErrors.notFound(`Route '${raw}' not found.`, 'Did you mean to append `.svg`?')
}

const DEFAULT_ELEMENT_FIELDS = ['id', 'title', 'category_id'] as const

/**
 * Response cap (R5) for the resolve endpoint. The resolver bundles
 * the full pinned schema slice plus the thin instance into a single
 * JSON document; for pathological inputs (many categories × many
 * elements × many locales) this can balloon. The 512 KB ceiling is
 * the contract the wire-path advertises — over-budget responses
 * surface as a 413 envelope rather than streaming a giant body.
 *
 * Measured against the canonical (sorted-key) serialization, not
 * `JSON.stringify`, so the threshold is byte-stable across runs and
 * matches what the response actually emits.
 */
const RESOLVE_RESPONSE_CAP_BYTES = 512 * 1024

const DARK_SUFFIX = '.dark'

/**
 * Split a variant URL token into a base id and an optional `.dark`
 * modifier. Returns `null` when the base is empty or contains
 * additional dots — the route layer treats that as an unknown variant.
 *
 * Examples:
 *   `default`        → { base: 'default',   dark: false }
 *   `dark`           → { base: 'dark',      dark: false }
 *   `vendor`         → { base: 'vendor',    dark: false }
 *   `vendor.dark`    → { base: 'vendor',    dark: true  }
 */
function parseVariantToken(
  token: string,
): { base: string; dark: boolean } | null {
  if (token.endsWith(DARK_SUFFIX)) {
    const base = token.slice(0, -DARK_SUFFIX.length)
    if (base.length === 0 || base.includes('.')) return null
    return { base, dark: true }
  }
  if (token.includes('.')) return null
  if (token.length === 0) return null
  return { base: token, dark: false }
}

/**
 * Resolve a variant URL token to the `ComposeVariant` the pure
 * compositor accepts. Returns `null` when the token isn't one of the
 * reserved names (`default`, `dark`) and doesn't match any context
 * value on the element's category — the caller translates that into a
 * 404 with a `valid_variants` fix hint.
 *
 * Tag-style context values (`color: null`) fall back to `default`
 * (or `dark` when the token carries the `.dark` suffix), so URLs like
 * `icon.vendor.svg` always resolve to a renderable icon. Colored
 * context values render the same bytes regardless of `.dark` — color
 * is intrinsic identity and the inner symbol already auto-contrasts.
 */
function resolveComposeVariant(
  variant: string,
  category: Category,
): ComposeVariant | null {
  const parsed = parseVariantToken(variant)
  if (!parsed) return null
  const { base, dark } = parsed
  if (base === 'default') return dark ? 'dark' : 'default'
  if (base === 'dark') return dark ? null : 'dark'
  const ctxValue = category.element_context?.values.find((v) => v.id === base)
  if (!ctxValue) return null
  if (ctxValue.color === null) return dark ? 'dark' : 'default'
  return {
    kind: 'colored',
    color: ctxValue.color,
    ...(category.element_context?.scale !== undefined ? { outline: true } : {}),
  }
}

/**
 * Human-readable list of the variants a given category supports.
 * Always includes `default` and `dark`; appends each context-value id
 * and its `.dark` companion when the category declares an
 * `element_context`.
 * Used for the fix-hint body on a 404 unknown-variant response.
 */
function validVariantsFor(category: Category): string[] {
  const base = ['default', 'dark']
  const ctxIds =
    category.element_context?.values.flatMap((v) => [v.id, `${v.id}${DARK_SUFFIX}`]) ?? []
  return [...base, ...ctxIds]
}

/**
 * Emit a structured JSON log line when the composed-icon route falls
 * back to on-the-fly composition. In production this signals either a
 * stale R2 (build ran, upload pending) or a consumer URL referencing
 * an invalid variant. The line is filterable by `event` in the
 * Cloudflare observability UI.
 *
 * No dedicated telemetry module exists in this codebase (the request
 * logger at `api/src/middleware/logging.ts` is the only precedent);
 * a JSON line is the established pattern.
 */
function logIconMissFallback(meta: {
  version: string
  element_id: string
  variant: string
}): void {
  console.log(
    JSON.stringify({ level: 'info', event: 'icon_miss_fallback', ...meta }),
  )
}

/**
 * Shared handler for `GET /schemas/:version/elements/:element_id/icon[.<variant>].svg`.
 *
 * Flow:
 *   1. Resolve version + validate `element_id` / `variant` against
 *      `ID_REGEX` (path-traversal guard).
 *   2. Try the pre-baked R2 point-read via `loadComposedIconSvg` — hot
 *      path for production traffic.
 *   3. On miss, emit an `icon_miss_fallback` metric and compose the
 *      icon on the fly with the same pure `composeIcon` function used
 *      at build time (guarantees byte parity).
 *
 * No R2 write-back on miss — persistence comes from the next
 * `schema:build` + upload.
 */
async function composedIconHandler(
  c: Context<AppEnv>,
  variant: string,
): Promise<Response> {
  const ctx = loadCtx(c)
  const version = await resolveKnownVersion(ctx, c.req.param('version') ?? '')
  const elementId = c.req.param('element_id') ?? ''
  if (!ID_REGEX.test(elementId)) {
    throw apiErrors.badRequest(
      `Invalid element_id '${elementId}'.`,
      undefined,
      'Use [a-zA-Z0-9_-] only.',
    )
  }
  // Variants may carry a `.dark` suffix (e.g. `vendor.dark`); the path
  // guard runs against the parsed base id, not the raw token.
  const parsedVariant = parseVariantToken(variant)
  if (!parsedVariant || !ID_REGEX.test(parsedVariant.base)) {
    throw apiErrors.badRequest(
      `Invalid variant '${variant}'.`,
      undefined,
      'Use [a-zA-Z0-9_-] only, optionally followed by `.dark`.',
    )
  }

  const manifest = await loadManifest(ctx, version)
  if (!manifest) {
    throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
  }

  // 1. Pre-baked hot path.
  const prebaked = await loadComposedIconSvg(ctx, version, elementId, variant)
  if (prebaked) {
    c.header('Content-Type', 'image/svg+xml; charset=utf-8')
    setIconCacheHeaders(c, manifest, { prebaked: true })
    return c.body(prebaked)
  }

  // 2. Miss-fallback: observability + on-the-fly composition.
  logIconMissFallback({
    version: version.canonical,
    element_id: elementId,
    variant,
  })

  const element = await loadElement(ctx, version, elementId)
  if (!element) {
    throw apiErrors.notFound(
      `Element '${elementId}' not found in ${version.canonical}.`,
      'Use GET /api/v2/schemas/:version/elements to enumerate available element ids.',
    )
  }

  const category = await loadCategory(ctx, version, element.category_id)
  if (!category) {
    // Build-time invariant; categories referenced by elements are
    // validated at `schema:build`. Surface as a clean 404 rather than
    // crashing the request.
    throw apiErrors.notFound(
      `Category '${element.category_id}' referenced by '${elementId}' not found in ${version.canonical}.`,
    )
  }

  const composeVariant = resolveComposeVariant(variant, category)
  if (!composeVariant) {
    throw apiErrors.notFound(
      `Unknown variant '${variant}' for element '${elementId}'.`,
      `Valid variants: ${validVariantsFor(category).join(', ')}.`,
    )
  }

  const symbolSvg = await loadSymbolSvg(ctx, version, element.symbol_id)
  if (!symbolSvg) {
    throw apiErrors.notFound(
      `Symbol '${element.symbol_id}' not found in ${version.canonical}.`,
    )
  }

  const svg = composeIcon({
    shape: category.shape,
    symbolSvg,
    variant: composeVariant,
  })
  c.header('Content-Type', 'image/svg+xml; charset=utf-8')
  setIconCacheHeaders(c, manifest, { prebaked: false })
  return c.body(svg)
}

function loadCtx(c: { env: Env; executionCtx?: { waitUntil(p: Promise<unknown>): void } }): LoadContext {
  return { bucket: c.env.CONTENT, ctx: c.executionCtx }
}

/**
 * Mount the REST surface at `/api/v2`. Returns a Hono sub-app the
 * caller can `app.route('/api/v2', restApp())`.
 *
 * Routes:
 *   GET  /schemas
 *   GET  /schemas/:version/manifest
 *   GET  /schemas/:version/translations
 *   GET  /schemas/:version/categories
 *   GET  /schemas/:version/elements
 *   GET  /schemas/:version/elements/:element_id
 *   POST /schemas/:version/validate
 */
export function createRestApp() {
  const app = new Hono<AppEnv>()

  app.get('/schemas', async (c) => {
    const ctx = loadCtx(c)
    const index = await loadSchemaIndex(ctx)
    return c.json({ ok: true, versions: index.versions })
  })

  app.get('/schemas/:version/manifest', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
    setVersionHeaders(c, manifest)
    return c.json({ ok: true, manifest })
  })

  // Translation review status. Served from `translations.json`, which
  // sits outside `content_hash` and can change in place even on a
  // stable version — hence a short `max-age` instead of `immutable`.
  app.get('/schemas/:version/translations', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
    const flagStatus = c.req.query('flag_status') ?? DEFAULT_FLAG_STATUS
    if (!isFlagStatusFilter(flagStatus)) {
      throw apiErrors.badRequest(
        `Invalid flag_status '${flagStatus}'.`,
        undefined,
        `Use one of: ${FLAG_STATUS_FILTERS.join(', ')}.`,
      )
    }
    const payload = buildTranslationsPayload(manifest, await loadTranslations(ctx, version), {
      locales: parseLocalesParam(c.req.query('locales')),
      flagStatus,
    })
    setVersionHeaders(c, manifest)
    if (manifest.status === 'stable') {
      c.header('Cache-Control', `public, max-age=${TRANSLATIONS_TTL_SECONDS}`)
    }
    return c.json({ ok: true, ...payload })
  })

  app.get('/schemas/:version/categories', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
    const allow = parseLocalesParam(c.req.query('locales'))
    const categories = (await loadCategories(ctx, version)) ?? []
    const filtered = categories.map((cat) => deepFilterLocales(cat, allow))
    setVersionHeaders(c, manifest)
    return c.json({ ok: true, version: version.canonical, categories: filtered })
  })

  app.get('/schemas/:version/elements', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)

    const allow = parseLocalesParam(c.req.query('locales'))
    const fields = parseFieldsParam(c.req.query('fields')) ?? DEFAULT_ELEMENT_FIELDS
    const limit = parseLimitParam(c.req.query('limit'))
    const offset = decodeCursor(c.req.query('cursor'))
    const categoryFilter = c.req.query('category_id')
    const query = c.req.query('query')

    let elements = (await loadElements(ctx, version)) ?? []
    if (categoryFilter) {
      elements = elements.filter((el) => el.category_id === categoryFilter)
    }

    if (query && query.trim().length > 0) {
      const searchLocale = (c.req.query('locale') ?? 'en') as 'en'
      const ids = await searchElementIds({ ctx, version, locale: searchLocale, query })
      // `null` means no index for this locale — leave elements in
      // natural order rather than zeroing them out.
      if (ids !== null) {
        elements = reorderByIds(elements, ids)
      }
    }

    const { page, nextCursor } = paginate(elements, offset, limit)
    const projected = page.map((el) => projectFields(el, fields))
    const filtered = projected.map((el) => deepFilterLocales(el, allow))

    setVersionHeaders(c, manifest)
    return c.json({
      ok: true,
      version: version.canonical,
      elements: filtered,
      meta: {
        total: elements.length,
        returned: filtered.length,
        next_cursor: nextCursor,
      },
    })
  })

  app.get('/schemas/:version/elements/:element_id', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
    const elementId = c.req.param('element_id')
    const element = await loadElement(ctx, version, elementId)
    if (!element) {
      throw apiErrors.notFound(
        `Element '${elementId}' not found in ${version.canonical}.`,
        'Use GET /api/v2/schemas/:version/elements to enumerate available element ids.',
      )
    }
    const allow = parseLocalesParam(c.req.query('locales'))
    const fields = parseFieldsParam(c.req.query('fields')) ?? 'all'
    const projected = projectFields(element, fields)
    const filtered = deepFilterLocales(projected, allow)
    setVersionHeaders(c, manifest)
    return c.json({ ok: true, version: version.canonical, element: filtered })
  })

  app.post('/schemas/:version/validate', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)

    let raw: unknown
    try {
      raw = await c.req.json()
    } catch {
      throw apiErrors.badRequest(
        'Invalid JSON body.',
        undefined,
        'Send a valid JSON datachain-instance payload.',
      )
    }

    let parsed
    try {
      parsed = DatachainInstanceSchema.parse(raw)
    } catch (e) {
      if (e instanceof ZodError) {
        const errors = e.issues.map((iss) => ({
          code: 'parse_error',
          message: iss.message,
          path: iss.path.join('.'),
          fix_hint: 'Fix the field shape and retry.',
        }))
        return c.json({ ok: false, errors }, 200)
      }
      throw e
    }

    const datachainType = await loadDatachainType(ctx, version)
    const categories = (await loadCategories(ctx, version)) ?? []
    const elements = (await loadElements(ctx, version)) ?? []
    if (!datachainType) {
      throw apiErrors.notFound(`Datachain type for ${version.canonical} missing.`)
    }
    const result = validateInstance(
      { manifest, datachainType, categories, elements, symbols: {} },
      parsed,
    )
    setVersionHeaders(c, manifest)
    if (result.ok) {
      return c.json({ ok: true, warnings: result.warnings }, 200)
    }
    return c.json({ ok: false, errors: result.errors, warnings: result.warnings }, 200)
  })

  // POST /schemas/:version/resolve
  //
  // Composes the thin instance + pinned schema slice into a
  // `ResolvedDatachainInstance` per R3. Preserves the validate handler's
  // soft-failure contract (R8): JSON parse / Zod parse / semantic
  // validate errors return HTTP 200 with `{ ok: false, errors }`.
  // R7 dictates the order (validate before resolve); the 512 KB
  // response cap (R5) is enforced after assembly so consumers get
  // a typed 413 envelope rather than a truncated body.
  app.post('/schemas/:version/resolve', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)

    let raw: unknown
    try {
      raw = await c.req.json()
    } catch {
      throw apiErrors.badRequest(
        'Invalid JSON body.',
        undefined,
        'Send a valid JSON datachain-instance payload.',
      )
    }

    let parsed
    try {
      parsed = DatachainInstanceSchema.parse(raw)
    } catch (e) {
      if (e instanceof ZodError) {
        const errors = e.issues.map((iss) => ({
          code: 'parse_error',
          message: iss.message,
          path: iss.path.join('.'),
          fix_hint: 'Fix the field shape and retry.',
        }))
        return c.json({ ok: false, errors }, 200)
      }
      throw e
    }

    const datachainType = await loadDatachainType(ctx, version)
    const categories = (await loadCategories(ctx, version)) ?? []
    const elements = (await loadElements(ctx, version)) ?? []
    if (!datachainType) {
      throw apiErrors.notFound(`Datachain type for ${version.canonical} missing.`)
    }

    // R7: run the existing thin semantic validator before resolve.
    // Soft-failure mirrors the /validate handler's envelope shape
    // exactly so callers can swap endpoints without re-handling.
    const semantic = validateInstance(
      { manifest, datachainType, categories, elements, symbols: {} },
      parsed,
    )
    if (!semantic.ok) {
      setVersionHeaders(c, manifest)
      return c.json(
        { ok: false, errors: semantic.errors, warnings: semantic.warnings },
        200,
      )
    }

    const schemaCtx: SchemaContext = {
      manifest,
      datachain_type: datachainType,
      categories,
      elements,
    }
    const resolved = resolve(parsed, schemaCtx)

    // R5: response cap. Use the canonical serialization so the
    // measured byte length matches what the response body emits and
    // is stable run-to-run.
    const serialized = canonicalStringify(resolved)
    const byteLength = new TextEncoder().encode(serialized).byteLength
    if (byteLength > RESOLVE_RESPONSE_CAP_BYTES) {
      throw apiErrors.payloadTooLarge(
        `Resolved bundle exceeds ${RESOLVE_RESPONSE_CAP_BYTES}-byte cap (got ${byteLength}).`,
        'Reduce locales/elements/categories pinned by the schema, or fetch the schema content separately.',
      )
    }

    setVersionHeaders(c, manifest)
    return c.json(resolved, 200)
  })

  // POST /schemas/:version/validate_resolved
  //
  // Validates a pre-resolved (snapshot-pinned) datachain. Same
  // soft-failure pattern as /validate — Zod parse and semantic
  // findings both return HTTP 200 + `{ ok: false, errors }`. R9
  // (snapshot consistency) is graceful: when the pinned version is
  // absent from `INDEX_KEY` the loader returns `null` and the rule
  // is skipped — other rules still run.
  app.post('/schemas/:version/validate_resolved', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version'))
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)

    let raw: unknown
    try {
      raw = await c.req.json()
    } catch {
      throw apiErrors.badRequest(
        'Invalid JSON body.',
        undefined,
        'Send a valid JSON resolved-datachain payload.',
      )
    }

    let parsed
    try {
      parsed = ResolvedDatachainInstanceSchema.parse(raw)
    } catch (e) {
      if (e instanceof ZodError) {
        const errors = e.issues.map((iss) => ({
          code: 'parse_error',
          message: iss.message,
          path: iss.path.join('.'),
          fix_hint: 'Fix the field shape and retry.',
        }))
        return c.json({ ok: false, errors }, 200)
      }
      throw e
    }

    // R9 loader: the validator only runs snapshot consistency when
    // the loader returns a non-null `CanonicalSchema`. We load the
    // index up-front and short-circuit when the pinned version isn't
    // in `versions[]`, so we never issue store reads for a stale
    // pin. Canonical items are run through the same locale normalizer
    // the resolver uses so drift detection compares apples-to-apples
    // against any snapshot the resolver produced.
    //
    // The snapshot is pinned to `resolved.schema_version`, which may
    // differ from the URL `:version` — store reads, manifest, and
    // locale normalization all key off the snapshot's pinned version,
    // not the URL handle.
    const loadCanonicalSchema: LoadCanonicalSchema = async (
      schemaVersion,
    ): Promise<CanonicalSchema | null> => {
      const index = await loadSchemaIndex(ctx)
      const known = index.versions.some((entry) => entry.id === schemaVersion)
      if (!known) return null
      const snapVersion = normalizeVersionParam(schemaVersion)
      const snapManifest = await loadManifest(ctx, snapVersion)
      if (!snapManifest) return null
      const dt = await loadDatachainType(ctx, snapVersion)
      const cats = (await loadCategories(ctx, snapVersion)) ?? []
      const els = (await loadElements(ctx, snapVersion)) ?? []
      if (!dt) return null
      const locales = snapManifest.locales
      // `loadElements` returns MaterializedElement with `shape` +
      // `icon_variants` denormalized for icon-URL resolution; the
      // canonical Element schema (and the snapshot) does not carry
      // those. Strip them so drift detection compares apples-to-
      // apples — these fields are emit-time enrichment, not schema
      // content.
      const plainElements = els.map((e) => {
        const { shape: _shape, icon_variants: _iv, ...rest } = e as Element & {
          shape?: unknown
          icon_variants?: unknown
        }
        return rest
      })
      return {
        datachainType: normalizeDatachainTypeLocales(dt, locales),
        categories: cats.map((c) => normalizeCategoryLocales(c, locales)),
        elements: plainElements.map((e) => normalizeElementLocales(e, locales)),
      }
    }

    const result = await validateResolvedInstance(parsed, { loadCanonicalSchema })
    setVersionHeaders(c, manifest)
    if (result.ok) {
      return c.json({ ok: true, warnings: result.warnings }, 200)
    }
    return c.json({ ok: false, errors: result.errors, warnings: result.warnings }, 200)
  })

  // Shape primitive — bundled with the worker code; not versioned
  // because the shape enum itself is part of the structural schema.
  //
  // Hono treats `:shape.svg` as a single param name containing the
  // literal `.svg` suffix (its param regex is `[^\{\}]+`, which
  // includes dots). Rather than use the regex-constraint form — which
  // would turn bad inputs into a router-level 404 — we strip the
  // suffix in-handler and validate with `ID_REGEX` so
  // `..%2Findex.svg` and friends surface as a clean 400 bad_request.
  app.get('/shapes/:shape', async (c) => {
    const raw = c.req.param('shape') ?? ''
    const shape = stripSvgSuffix(raw)
    if (shape === null) throw notFoundSvgRoute(raw)
    if (!ID_REGEX.test(shape)) {
      throw apiErrors.badRequest(
        `Invalid shape '${shape}'.`,
        undefined,
        'Use [a-zA-Z0-9_-] only.',
      )
    }
    if (!SHAPE_NAMES.has(shape)) {
      throw apiErrors.notFound(
        `Unknown shape '${shape}'.`,
        `Valid shapes: ${VALID_SHAPES.join(', ')}.`,
      )
    }
    const fragment = getShapeSvgFragment(shape as ShapeType, { fill: 'none', stroke: '#000' })
    const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" width="36" height="36">${fragment}</svg>`
    c.header('Content-Type', 'image/svg+xml; charset=utf-8')
    setIconCacheHeaders(c)
    return c.body(body)
  })

  // Release-pinned symbol SVG. The `.svg` suffix handling mirrors the
  // shape route above.
  app.get('/schemas/:version/symbols/:symbol_id', async (c) => {
    const ctx = loadCtx(c)
    const version = await resolveKnownVersion(ctx, c.req.param('version') ?? '')
    const raw = c.req.param('symbol_id') ?? ''
    const symbolId = stripSvgSuffix(raw)
    if (symbolId === null) throw notFoundSvgRoute(raw)
    if (!ID_REGEX.test(symbolId)) {
      throw apiErrors.badRequest(
        `Invalid symbol_id '${symbolId}'.`,
        undefined,
        'Use [a-zA-Z0-9_-] only.',
      )
    }
    const manifest = await loadManifest(ctx, version)
    if (!manifest) throw apiErrors.notFound(`Manifest for ${version.canonical} missing.`)
    const svg = await loadSymbolSvg(ctx, version, symbolId)
    if (!svg) {
      throw apiErrors.notFound(
        `Symbol '${symbolId}' not found in ${version.canonical}.`,
        'List available symbols via the schema manifest.',
      )
    }
    c.header('Content-Type', 'image/svg+xml; charset=utf-8')
    setIconCacheHeaders(c, manifest)
    return c.body(svg)
  })

  // Composed icon — both default and non-default variants funnel
  // through the same route pattern. Two mount forms were considered:
  //
  //   (a) `icon.svg` literal + `icon.:variant` with in-code suffix
  //       stripping (mirrors the symbol / shape handlers).
  //   (b) a single `:icon_variant` param that captures the whole
  //       final segment (`icon.svg`, `icon.dark.svg`, …) and parses
  //       it by hand.
  //
  // Form (a) is cleaner in principle but Hono 4.12 refuses to match
  // the literal `icon.` prefix in `icon.:variant`: the `:variant`
  // param never gets populated for `icon.dark.svg` and the route
  // falls through to 404. Form (b) matches reliably at the cost of
  // doing the split in handler code — which we already do for the
  // `.svg` suffix anyway, so the ergonomic gap is small. We pick (b).
  app.get(
    '/schemas/:version/elements/:element_id/:icon_variant',
    async (c) => {
      const raw = c.req.param('icon_variant') ?? ''
      const stripped = stripSvgSuffix(raw)
      if (stripped === null) throw notFoundSvgRoute(raw)
      if (stripped === 'icon') return composedIconHandler(c, 'default')
      if (stripped.startsWith('icon.')) {
        return composedIconHandler(c, stripped.slice('icon.'.length))
      }
      throw notFoundSvgRoute(raw)
    },
  )

  return app
}
