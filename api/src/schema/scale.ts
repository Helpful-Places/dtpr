import { z } from 'zod'
import { LocaleValueArraySchema } from './locale.ts'
import type { ContextValue } from './context.ts'

const SLUG = /^[a-zA-Z0-9_-]+$/

/**
 * One step of an ordinal scale. `id` is the context value id a
 * datachain instance selects with `context_type_id`; `level` orders the
 * steps, higher meaning more of what the scale measures.
 *
 * `color` is the step's place on the scale's sequential color ramp:
 * lightness falls as `level` rises, so the order survives without a
 * legend. Only the lowest level may be `null`, for a step that means
 * "none of this" and renders as the plain, uncolored icon.
 */
export const ScaleLevelSchema = z
  .object({
    id: z.string().regex(SLUG).describe('Context value id selected by `context_type_id`'),
    level: z
      .number()
      .int()
      .nonnegative()
      .describe('Ordinal position; higher means more of what the scale measures'),
    name: LocaleValueArraySchema.describe(
      'Display name. Every level name on a scale is the same part of speech and completes the scale stem.',
    ),
    description: LocaleValueArraySchema.describe('Plain-language definition of this level'),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .nullable()
      .describe(
        'Six-digit hex color on the scale ramp, darker as level rises; null (lowest level only) renders the plain icon.',
      ),
  })
  .describe('One ordered step of a scale')

export type ScaleLevel = z.infer<typeof ScaleLevelSchema>

/**
 * An ordinal scale declared on the datachain type. Category contexts
 * bind to it with `element_context.scale`; the scale owns the ordered
 * levels so every bound context, and every consumer, shares one set of
 * names, definitions, colors and ranks. Because the datachain type is
 * always part of a resolved datachain's snapshot, the full definition
 * of each scale travels with every resolved datachain.
 */
export const ScaleSchema = z
  .object({
    id: z.string().regex(SLUG).describe('Scale id, unique within the datachain type'),
    name: LocaleValueArraySchema.describe('Name of what the scale measures, e.g. "Autonomy"'),
    description: LocaleValueArraySchema.describe(
      'What the scale measures and how to read it, including how a whole system is read from its elements (it is as identifying as its most identifying data).',
    ),
    stem: LocaleValueArraySchema.describe(
      'Short sentence opening every level name completes at system level, e.g. "The system is"',
    ),
    levels: z.array(ScaleLevelSchema).min(2).describe('Ordered steps, lowest level first'),
  })
  .describe('An ordinal scale that describes the system as a whole')

export type Scale = z.infer<typeof ScaleSchema>

/** Context values a scale-bound context exposes: the scale's levels. */
export function scaleContextValues(scale: Scale): ContextValue[] {
  return scale.levels.map((l) => ({
    id: l.id,
    name: l.name,
    description: l.description,
    color: l.color,
    level: l.level,
  }))
}

/**
 * Fill `values` on a raw (not yet Zod-parsed) context that binds to a
 * scale. Source YAML for a scale-bound context names the scale and
 * leaves `values` out; everything downstream (validator, icon
 * compositor, emitted JSON, snapshots) sees ordinary context values.
 * Returns the input untouched when it is not scale-bound, already
 * carries values, or names a scale that does not exist (the
 * `SCALE_UNKNOWN` rule reports that case).
 */
export function fillScaleContext(rawContext: unknown, scales: readonly Scale[]): unknown {
  if (rawContext === null || typeof rawContext !== 'object') return rawContext
  const ctx = rawContext as Record<string, unknown>
  if (typeof ctx.scale !== 'string' || ctx.values !== undefined) return rawContext
  const scale = scales.find((s) => s.id === ctx.scale)
  if (!scale) return rawContext
  return { ...ctx, values: scaleContextValues(scale) }
}
