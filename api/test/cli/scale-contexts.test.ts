import { describe, it, expect, beforeAll } from 'vitest'
import { fileURLToPath } from 'node:url'
import { parseVersion } from '../../cli/lib/version-parser.ts'
import { readSchemaVersion } from '../../cli/lib/yaml-reader.ts'
import { buildBundle } from '../../cli/lib/json-emitter.ts'
import { validateVersion } from '../../src/validator/index.ts'
import type { SchemaVersionSource } from '../../src/validator/types.ts'

/**
 * Reads the committed `dtpr@2026-11-10-beta` source: the first version
 * whose contexts bind to ordinal scales declared on the datachain type.
 * Guards the YAML → materialized-values path the unit tests cannot
 * reach, and that versions without scales still read the same.
 */
const schemasRoot = fileURLToPath(new URL('../../schemas', import.meta.url))

let source: SchemaVersionSource

beforeAll(async () => {
  source = await readSchemaVersion(schemasRoot, parseVersion('dtpr@2026-11-10-beta'))
})

const context = (categoryId: string) =>
  source.categories.find((c) => c.id === categoryId)!.element_context!

describe('dtpr@2026-11-10-beta scale-bound contexts', () => {
  it('validates with no errors or warnings', () => {
    expect(validateVersion(source)).toMatchObject({ ok: true, errors: [], warnings: [] })
  })

  it('fills pii values from the identifiability scale on both data categories', () => {
    for (const id of ['input_dataset', 'output_dataset']) {
      expect(context(id).scale).toBe('identifiability')
      expect(context(id).values.map((v) => [v.id, v.level, v.color])).toEqual([
        ['de_identified', 1, '#FCE9C2'],
        ['pseudonymous', 2, '#F5AD53'],
        ['identifiable', 3, '#C95B0A'],
      ])
    }
  })

  it('fills autonomy values, keeping the ids earlier datachains reference', () => {
    expect(context('action').values.map((v) => [v.id, v.level])).toEqual([
      ['human_decides', 1],
      ['human_oversees', 2],
      ['autonomous', 3],
    ])
  })

  it('gives every scale level name a stem to complete', () => {
    for (const id of ['input_dataset', 'output_dataset', 'action']) {
      expect(context(id).stem?.find((s) => s.locale === 'en')?.value).toMatch(/^The system /)
    }
  })

  it('keeps the context value ids, and so the icon variants, of the version before', () => {
    const { composedIcons, elements } = buildBundle(source)
    const el = elements.find((e) => e.id === 'input_about_a_measurement')!
    expect(el.icon_variants).toEqual([
      'default', 'dark',
      'de_identified', 'de_identified.dark',
      'pseudonymous', 'pseudonymous.dark',
      'identifiable', 'identifiable.dark',
    ])
    expect(composedIcons[`${el.id}/de_identified`]).toContain('fill="#FCE9C2" stroke="#000"')
  })

  it('names the lowest identifiability level for data that was never about people too', () => {
    const lowest = context('input_dataset').values[0]!
    expect(lowest.name.find((n) => n.locale === 'en')?.value).toBe('Non-identifiable data')
    expect(lowest.description.find((n) => n.locale === 'en')?.value).toContain('never about people')
  })

  it('no longer asks storage elements for a duration', () => {
    const storage = source.categories.find((c) => c.id === 'storage')!
    expect(storage.element_variables.map((v) => v.id)).toEqual(['additional_description'])
  })

  it('publishes the ids earlier versions used', () => {
    const changes = source.manifest.id_changes ?? []
    expect(changes.find((c) => c.from === 'functional_modes')?.to).toEqual(['action'])
    expect(changes.find((c) => c.from === 'human_executes')).toMatchObject({ to: ['human_oversees'], within: 'autonomy' })
    const elementIds = new Set(source.elements.map((e) => e.id))
    for (const change of changes.filter((c) => c.kind === 'element')) {
      for (const id of change.to) expect(elementIds.has(id)).toBe(true)
    }
  })
})

describe('versions without scales', () => {
  it('read exactly as before: authored values, free colors, no levels', async () => {
    const prior = await readSchemaVersion(schemasRoot, parseVersion('dtpr@2026-09-01-beta'))
    const pii = prior.categories.find((c) => c.id === 'input_dataset')!.element_context!
    expect(prior.datachainType.scales).toBeUndefined()
    expect(pii.scale).toBeUndefined()
    expect(pii.values.map((v) => [v.id, v.color, v.level])).toEqual([
      ['de_identified', '#4A90D9', undefined],
      ['pseudonymous', '#9575CD', undefined],
      ['identifiable', '#FFD700', undefined],
    ])
    expect(validateVersion(prior).ok).toBe(true)
  })
})
