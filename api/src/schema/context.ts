import { z } from 'zod'
import { LocaleValueArraySchema } from './locale.ts'

/**
 * Hex color pattern (#RRGGBB). Enforced both by Zod (here) and by
 * semantic rule #13 so error shapes stay consistent.
 */
const HexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/)
  .describe('Six-digit hex color, e.g. "#F28C28"')

/**
 * `color` is nullable: when null, the renderer presents the value as a
 * tag (no colored dot). Categorical contexts like Role use this; range
 * contexts like PII keep hex colors.
 */
export const ContextValueSchema = z
  .object({
    id: z.string().min(1).describe('Context value id, unique within its context'),
    name: LocaleValueArraySchema.describe('Display name, one entry per locale'),
    description: LocaleValueArraySchema.describe('Short explanation of this context value'),
    color: HexColorSchema.nullable().describe(
      'Six-digit hex color, or null. When null, the renderer treats the value as a tag instead of a colored dot. On a scale-bound context this is the scale level\'s color, filled in when the schema version is read — never authored per value.',
    ),
    level: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .describe(
        'Position of this value on the context\'s ordinal scale; higher means more of what the scale measures. Present only on scale-bound contexts, where it is copied from the scale level with the same id.',
      ),
    label: LocaleValueArraySchema.optional().describe(
      'Optional reader-facing lead-in shown before the placed element when this value is selected, e.g. "Run by" for the deployer role, so a page can print "Run by: City of Springfield" without its own wording.',
    ),
  })
  .describe('A single selectable value within a category context (e.g. "ai_only")')

export type ContextValue = z.infer<typeof ContextValueSchema>

export const ContextSchema = z
  .object({
    id: z.string().min(1).describe('Context dimension id, unique within the category'),
    name: LocaleValueArraySchema,
    description: LocaleValueArraySchema,
    stem: LocaleValueArraySchema.optional().describe(
      'Optional short sentence opening that every value name completes, e.g. "The system is" + "Autonomous". Renderers show it as the label above a value or the legend of a filter group. Value names in a context with a stem share one part of speech so each completes it.',
    ),
    scale: z
      .string()
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional()
      .describe(
        'Id of an ordinal scale declared on the datachain type (`DatachainType.scales[].id`). A scale-bound context does not author `values`: they are the scale\'s levels (id, name, description, color, level), filled in when the schema version is read.',
      ),
    required: z
      .boolean()
      .optional()
      .describe(
        'Instance strictness for context_type_id: true → omission is an error; false → omission is silent (the context is an optional annotation); absent → omission warns (CONTEXT_TYPE_MISSING).',
      ),
    values: z
      .array(ContextValueSchema)
      .min(1)
      .describe('Selectable values. Ids must be unique within this context (rule 3).'),
  })
  .describe('A context dimension authored on a category; instances pick one of its values')

export type Context = z.infer<typeof ContextSchema>
