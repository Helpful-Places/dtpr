import { contrastRatio, innerColorForShape, parseHex, relativeLuminance } from '../../icons/color.ts'
import type { Context } from '../../schema/context.ts'
import type { Scale } from '../../schema/scale.ts'
import type { SchemaVersionSource, SemanticError } from '../types.ts'
import { err, warn } from '../types.ts'

const WCAG_AA_NORMAL = 4.5

/**
 * Ordinal scales (`DatachainType.scales`) and the contexts bound to
 * them.
 *
 *  - `SCALE_DUPLICATE`: scale ids are unique within the datachain type.
 *  - `SCALE_LEVELS_INVALID`: level ids are unique, and `level` values
 *    are unique and listed lowest first.
 *  - `SCALE_RAMP_NOT_SEQUENTIAL`: lightness falls as level rises, so
 *    the ramp carries the order on its own; only the lowest level may
 *    be uncolored.
 *  - `SCALE_UNKNOWN`: a context names a scale the type does not declare.
 *  - `SCALE_CONTEXT_VALUES_MISMATCH`: a scale-bound context exposes
 *    exactly the scale's levels (id, level, color). Source YAML leaves
 *    `values` out and the reader fills them in, so this only fires on
 *    hand-built sources that drift from the scale.
 *  - `CONTEXT_LEVEL_WITHOUT_SCALE`: `level` on a value of a context
 *    that is not bound to a scale would be an order no consumer can
 *    look up.
 *  - `COLOR_CONTRAST_LOW` (warning): each level color keeps the composed
 *    inner glyph at WCAG AA contrast, as for free context colors.
 */
export function checkScales(source: SchemaVersionSource): SemanticError[] {
  const findings: SemanticError[] = []
  const scales = source.datachainType.scales ?? []
  const scaleById = new Map<string, Scale>()

  for (const [si, scale] of scales.entries()) {
    const base = `datachainType.scales[${si}]`
    if (scaleById.has(scale.id)) {
      findings.push(
        err('SCALE_DUPLICATE', `Duplicate scale id: ${scale.id}`, {
          path: `${base}.id`,
          fix_hint: `Rename or remove one of the scales with id '${scale.id}'.`,
        }),
      )
    } else {
      scaleById.set(scale.id, scale)
    }

    const seenIds = new Set<string>()
    let prevLevel: number | undefined
    let prevLuminance: number | undefined
    for (const [li, lvl] of scale.levels.entries()) {
      const path = `${base}.levels[${li}]`
      if (seenIds.has(lvl.id)) {
        findings.push(
          err('SCALE_LEVELS_INVALID', `Scale '${scale.id}' repeats level id '${lvl.id}'`, {
            path: `${path}.id`,
            fix_hint: `Give every level of the scale its own id.`,
          }),
        )
      }
      seenIds.add(lvl.id)
      if (prevLevel !== undefined && lvl.level <= prevLevel) {
        findings.push(
          err(
            'SCALE_LEVELS_INVALID',
            `Scale '${scale.id}' level '${lvl.id}' (${lvl.level}) does not rise above the level before it (${prevLevel})`,
            {
              path: `${path}.level`,
              fix_hint: `List levels lowest first, each with a higher 'level' than the one before.`,
            },
          ),
        )
      }
      prevLevel = lvl.level

      if (lvl.color === null) {
        if (li !== 0) {
          findings.push(
            err(
              'SCALE_RAMP_NOT_SEQUENTIAL',
              `Scale '${scale.id}' level '${lvl.id}' has no color but is not the lowest level`,
              {
                path: `${path}.color`,
                fix_hint: `Only the lowest level may be uncolored (null). Give this level a ramp color darker than the level below it.`,
              },
            ),
          )
        }
        continue
      }
      const rgb = parseHex(lvl.color)
      if (!rgb) continue // Zod rejects malformed hex before this rule runs.
      const luminance = relativeLuminance(rgb)
      if (prevLuminance !== undefined && luminance >= prevLuminance) {
        findings.push(
          err(
            'SCALE_RAMP_NOT_SEQUENTIAL',
            `Scale '${scale.id}' level '${lvl.id}' color ${lvl.color} is not darker than the level below it`,
            {
              path: `${path}.color`,
              fix_hint: `Use one sequential ramp: each level darker than the one before, so lightness alone carries the order.`,
            },
          ),
        )
      }
      prevLuminance = luminance

      const innerShort = innerColorForShape(lvl.color)
      const ratio = contrastRatio(lvl.color, innerShort === '#000' ? '#000000' : '#FFFFFF')
      if (Number.isFinite(ratio) && ratio < WCAG_AA_NORMAL) {
        findings.push(
          warn(
            'COLOR_CONTRAST_LOW',
            `Scale '${scale.id}' level '${lvl.id}' color ${lvl.color} has low contrast (${ratio.toFixed(2)}:1) against its composed inner color ${innerShort}`,
            {
              path: `${path}.color`,
              fix_hint: `Choose a darker or lighter color so the 4.5:1 WCAG AA ratio is met against ${innerShort}.`,
            },
          ),
        )
      }
    }
  }

  const checkContext = (ctx: Context | undefined, path: string, owner: string) => {
    if (!ctx) return
    if (ctx.scale === undefined) {
      for (const [vi, v] of ctx.values.entries()) {
        if (v.level !== undefined) {
          findings.push(
            err(
              'CONTEXT_LEVEL_WITHOUT_SCALE',
              `${owner} context value '${v.id}' has a level but its context is not bound to a scale`,
              {
                path: `${path}.values[${vi}].level`,
                fix_hint: `Bind the context to a scale declared on the datachain type ('scale: <id>'), or remove 'level'.`,
              },
            ),
          )
        }
      }
      return
    }
    const scale = scaleById.get(ctx.scale)
    if (!scale) {
      findings.push(
        err('SCALE_UNKNOWN', `${owner} context '${ctx.id}' binds to unknown scale '${ctx.scale}'`, {
          path: `${path}.scale`,
          fix_hint: `Declare the scale under 'scales' in datachain-type.yaml, or use one of [${[...scaleById.keys()].join(', ')}].`,
        }),
      )
      return
    }
    const same =
      ctx.values.length === scale.levels.length &&
      ctx.values.every((v, i) => {
        const lvl = scale.levels[i]!
        return v.id === lvl.id && v.level === lvl.level && v.color === lvl.color
      })
    if (!same) {
      findings.push(
        err(
          'SCALE_CONTEXT_VALUES_MISMATCH',
          `${owner} context '${ctx.id}' does not expose exactly the levels of scale '${scale.id}'`,
          {
            path: `${path}.values`,
            fix_hint: `Leave 'values' off a scale-bound context; they are filled in from the scale's levels.`,
          },
        ),
      )
    }
  }

  for (const [ci, cat] of source.categories.entries()) {
    checkContext(cat.element_context, `categories[${ci}].element_context`, `Category '${cat.id}'`)
  }
  for (const [ei, el] of source.elements.entries()) {
    checkContext(el.context, `elements[${ei}].context`, `Element '${el.id}'`)
  }

  return findings
}
