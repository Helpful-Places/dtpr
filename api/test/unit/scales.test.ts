import { describe, it, expect } from 'vitest'
import { composeIcon } from '../../src/icons/compositor.ts'
import type { Category } from '../../src/schema/category.ts'
import type { Element } from '../../src/schema/element.ts'
import type { LocaleCode, LocaleValue } from '../../src/schema/locale.ts'
import { SchemaManifestSchema } from '../../src/schema/manifest.ts'
import {
  ScaleSchema,
  fillScaleContext,
  scaleContextValues,
  type Scale,
} from '../../src/schema/scale.ts'
import { validateVersion } from '../../src/validator/index.ts'
import type { SchemaVersionSource } from '../../src/validator/types.ts'

const loc = (locale: LocaleCode, value: string): LocaleValue => ({ locale, value })

function identifiability(): Scale {
  return {
    id: 'identifiability',
    name: [loc('en', 'Identifiability')],
    description: [loc('en', 'How directly the data points to a person.')],
    stem: [loc('en', 'The system uses')],
    levels: [
      { id: 'not_personal', level: 0, name: [loc('en', 'No personal data')], description: [loc('en', 'd')], color: null },
      { id: 'de_identified', level: 1, name: [loc('en', 'Anonymous data')], description: [loc('en', 'd')], color: '#FCE9C2' },
      { id: 'pseudonymous', level: 2, name: [loc('en', 'Pseudonymous data')], description: [loc('en', 'd')], color: '#F5AD53' },
      { id: 'identifiable', level: 3, name: [loc('en', 'Identifiable data')], description: [loc('en', 'd')], color: '#C95B0A' },
    ],
  }
}

function category(id: string, scale?: Scale): Category {
  return {
    id,
    name: [loc('en', id)],
    description: [loc('en', `${id} description`)],
    prompt: [],
    authoring_guidance: [],
    examples: [],
    sources: [],
    required: false,
    order: 1,
    datachain_type: 'dtpr',
    shape: 'circle',
    element_variables: [],
    ...(scale
      ? {
          element_context: {
            id: 'pii',
            name: [loc('en', 'Identifiability')],
            description: [loc('en', 'How identifiable the data is.')],
            scale: scale.id,
            values: scaleContextValues(scale),
          },
        }
      : {}),
  }
}

function element(id: string, category_id: string): Element {
  return {
    id,
    category_id,
    title: [loc('en', id)],
    description: [loc('en', `${id} description`)],
    authoring_guidance: [],
    examples: [],
    sources: [],
    symbol_id: 'dot',
    variables: [],
  }
}

function source(scale: Scale = identifiability()): SchemaVersionSource {
  return {
    manifest: {
      version: 'dtpr@2026-11-10-beta',
      status: 'beta',
      created_at: '2026-11-10T00:00:00.000Z',
      notes: '',
      content_hash: `sha256-${'0'.repeat(64)}`,
      locales: ['en'],
    },
    datachainType: {
      id: 'dtpr',
      name: [loc('en', 'Datachain')],
      description: [],
      categories: ['input_dataset', 'output_dataset', 'purpose'],
      subchains: [],
      scales: [scale],
      locales: ['en'],
      sources: [],
    },
    categories: [category('input_dataset', scale), category('output_dataset', scale), category('purpose')],
    elements: [
      element('input_biometric', 'input_dataset'),
      element('input_measurement', 'input_dataset'),
      element('output_decision', 'output_dataset'),
      element('mobility', 'purpose'),
    ],
    symbols: { dot: '<svg viewBox="0 0 36 36"><path d="M4 4h28v28H4z"/></svg>' },
  }
}

const codes = (s: SchemaVersionSource) => validateVersion(s).errors.map((e) => e.code)

describe('fillScaleContext', () => {
  it('fills values from the scale levels when the context names a scale', () => {
    const filled = fillScaleContext({ id: 'pii', scale: 'identifiability' }, [identifiability()]) as {
      values: { id: string; level: number; color: string | null }[]
    }
    expect(filled.values.map((v) => [v.id, v.level, v.color])).toEqual([
      ['not_personal', 0, null],
      ['de_identified', 1, '#FCE9C2'],
      ['pseudonymous', 2, '#F5AD53'],
      ['identifiable', 3, '#C95B0A'],
    ])
  })

  it('leaves authored values, unbound contexts and unknown scales alone', () => {
    const authored = { id: 'pii', scale: 'identifiability', values: [] }
    expect(fillScaleContext(authored, [identifiability()])).toBe(authored)
    const unbound = { id: 'role' }
    expect(fillScaleContext(unbound, [identifiability()])).toBe(unbound)
    const unknown = { id: 'pii', scale: 'nope' }
    expect(fillScaleContext(unknown, [identifiability()])).toBe(unknown)
    expect(fillScaleContext(undefined, [identifiability()])).toBeUndefined()
  })
})

describe('scale rules', () => {
  it('accepts a sequential ramp with an uncolored lowest level', () => {
    expect(validateVersion(source())).toMatchObject({ ok: true, warnings: [] })
  })

  it('rejects a ramp that does not darken with level', () => {
    const scale = identifiability()
    scale.levels[2]!.color = '#FFF6E0'
    expect(codes(source(scale))).toContain('SCALE_RAMP_NOT_SEQUENTIAL')
  })

  it('rejects an uncolored level above the lowest', () => {
    const scale = identifiability()
    scale.levels[1]!.color = null
    expect(codes(source(scale))).toContain('SCALE_RAMP_NOT_SEQUENTIAL')
  })

  it('rejects levels that are out of order or repeated', () => {
    const scale = identifiability()
    scale.levels[3]!.level = 2
    expect(codes(source(scale))).toContain('SCALE_LEVELS_INVALID')
  })

  it('rejects a context bound to an undeclared scale', () => {
    const s = source()
    s.categories[0]!.element_context!.scale = 'reach'
    expect(codes(s)).toContain('SCALE_UNKNOWN')
  })

  it('rejects scale-bound values that drift from the scale', () => {
    const s = source()
    s.categories[0]!.element_context!.values[3]!.color = '#FFD700'
    expect(codes(s)).toContain('SCALE_CONTEXT_VALUES_MISMATCH')
  })

  it('rejects a level on a context that is not bound to a scale', () => {
    const s = source()
    delete s.categories[1]!.element_context!.scale
    expect(codes(s)).toContain('CONTEXT_LEVEL_WITHOUT_SCALE')
  })

  it('requires localized scale strings', () => {
    const scale = identifiability()
    scale.stem = []
    expect(codes(source(scale))).toContain('LOCALE_FIELD_EMPTY')
  })

  it('needs at least two levels', () => {
    expect(ScaleSchema.safeParse({ ...identifiability(), levels: identifiability().levels.slice(0, 1) }).success).toBe(false)
  })
})

describe('composeIcon — scale outline', () => {
  const symbolSvg = '<svg viewBox="0 0 36 36"><path d="M4 4h28v28H4z"/></svg>'

  it('keeps the dark outline on a light scale color', () => {
    const out = composeIcon({ shape: 'circle', symbolSvg, variant: { kind: 'colored', color: '#FCE9C2', outline: true } })
    expect(out).toContain('fill="#FCE9C2" stroke="#000" stroke-width="2"')
    expect(out).toContain('<g color="#000">')
  })

  it('falls back to a self-colored edge where the glyph is white', () => {
    const out = composeIcon({ shape: 'circle', symbolSvg, variant: { kind: 'colored', color: '#003366', outline: true } })
    expect(out).toContain('fill="#003366" stroke="#003366" stroke-width="2"')
  })
})

describe('manifest id_changes', () => {
  const base = {
    version: 'dtpr@2026-11-10-beta',
    status: 'beta',
    created_at: '2026-11-10T00:00:00.000Z',
    content_hash: `sha256-${'0'.repeat(64)}`,
    locales: ['en'],
  }

  it('accepts renames, splits and removals', () => {
    const parsed = SchemaManifestSchema.parse({
      ...base,
      id_changes: [
        { kind: 'category', from: 'functional_modes', to: ['action'], last_in: 'ai@2026-08-12-beta' },
        { kind: 'element', from: 'analytical_mode', to: ['predicts', 'recommends', 'decides'], last_in: 'ai@2026-08-12-beta' },
        { kind: 'variable', from: 'duration', to: [], within: 'storage', last_in: 'dtpr@2026-09-01-beta' },
      ],
    })
    expect(parsed.id_changes).toHaveLength(3)
  })

  it('stays optional so earlier versions parse unchanged', () => {
    expect(SchemaManifestSchema.parse(base).id_changes).toBeUndefined()
  })
})
