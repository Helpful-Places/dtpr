import { z } from 'zod'
import { LocaleCodeSchema } from './locale.ts'

/**
 * Canonical version string: `{type}@{YYYY-MM-DD}[-beta]`. Parser +
 * validator live in cli/lib/version-parser.ts; Zod enforces the
 * format here so bad manifests fail fast.
 */
export const VersionStringSchema = z
  .string()
  .regex(/^[a-zA-Z0-9_-]+@\d{4}-\d{2}-\d{2}(-beta)?$/)
  .describe('Canonical version string: `{type}@{YYYY-MM-DD}[-beta]`')

export const SchemaStatusSchema = z
  .enum(['beta', 'stable'])
  .describe('beta is mutable; stable is immutable once promoted')

const IdSchema = z.string().regex(/^[a-zA-Z0-9_-]+$/)

/**
 * One id that existed in an earlier version of this lineage and is not
 * an id of the same kind in this version. `to` lists what carries its
 * meaning now: one entry is a rename (safe to rewrite mechanically),
 * several is a split (pick by meaning), none means it was removed.
 */
export const IdChangeSchema = z
  .object({
    kind: z.enum(['category', 'element', 'context_value', 'variable']),
    from: IdSchema.describe('Id as it appeared in an earlier version'),
    to: z
      .array(IdSchema)
      .describe('Ids in this version that replace it: one = rename, several = split, none = removed'),
    within: IdSchema.optional().describe(
      'Scope of the id: the context id for a `context_value`, the category id for a `variable`. Omitted for categories and elements, whose ids are unique across the version.',
    ),
    last_in: VersionStringSchema.describe('Latest version that still used the `from` id'),
  })
  .describe('An id from an earlier version mapped to its replacement in this version')

export type IdChange = z.infer<typeof IdChangeSchema>

export const SchemaManifestSchema = z
  .object({
    version: VersionStringSchema,
    status: SchemaStatusSchema,
    created_at: z.string().datetime().describe('ISO 8601 timestamp of version creation'),
    notes: z.string().default('').describe('Free-form authoring notes'),
    content_hash: z
      .string()
      .regex(/^sha256-[0-9a-f]{64}$/)
      .describe('sha256 of the canonicalized bundle (CLI-computed at build time)'),
    locales: z
      .array(LocaleCodeSchema)
      .min(1)
      .describe('Locale allow-list mirrored from datachain-type.yaml'),
    id_changes: z
      .array(IdChangeSchema)
      .optional()
      .describe(
        'Cumulative, machine-readable map of ids from earlier versions of this lineage that no longer exist here, each with its replacement. Lets a consumer upgrade pinned datachains or keep reading old ones without carrying its own alias table.',
      ),
  })
  .describe('Schema version manifest served at /api/v2/schemas/:version/manifest')

export type SchemaManifest = z.infer<typeof SchemaManifestSchema>
