#!/usr/bin/env node
/**
 * Check every proposal file under proposals/ (see proposals/README.md).
 *
 *   pnpm test:proposals
 *
 * Node builtins only, like plugin/verify.mjs, so CI runs it without an
 * install. A suggestion comes from someone outside the repository, often
 * through `dtpr-suggest-element`; a failure here should read as a plain
 * instruction they can act on in the GitHub web editor.
 *
 * For each proposals/elements/**\/*.md (README.md aside):
 *   - the filename is <YYYY-MM-DD>-<kebab-slug>.md;
 *   - the frontmatter has every required field, and `kind` is
 *     `element-suggestion`;
 *   - `schema_version` names a version under api/schemas/;
 *   - `category_id` is a category of that version;
 *   - `proposed_id` is snake_case, and (for an open suggestion, directly in
 *     proposals/elements/) not already an element of that version, nor
 *     proposed by another open suggestion;
 *   - every id in `closest_existing` is an element of that version;
 *   - the body has a "## Why DTPR needs this" section.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = dirname(HERE)
const ELEMENTS_DIR = join(HERE, 'elements')
const SCHEMAS_DIR = join(REPO_ROOT, 'api', 'schemas')

const REQUIRED = [
  'kind',
  'schema_version',
  'category_id',
  'proposed_id',
  'title_en',
  'description_en',
  'closest_existing',
  'system_class',
]
const KNOWN = new Set([...REQUIRED, 'submitted_via'])
const FILE_RE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/
const ID_RE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/
const VERSION_RE = /^([a-z][a-z0-9_-]*)@(\d{4}-\d{2}-\d{2}(?:-beta)?)$/

const failures = []
const fail = (file, msg) => failures.push(`${relative(REPO_ROOT, file)}: ${msg}`)

/** Flat `key: value` frontmatter, with `>-` folded scalars and `[a, b]` lists. */
function parse(raw, file) {
  if (!raw.startsWith('---\n')) {
    fail(file, "must start with a '---' frontmatter block.")
    return null
  }
  const end = raw.indexOf('\n---\n', 4)
  if (end === -1) {
    fail(file, "frontmatter has no closing '---'.")
    return null
  }
  const fm = {}
  let folding = null
  for (const line of raw.slice(4, end).split('\n')) {
    if (folding && /^\s+\S/.test(line)) {
      fm[folding] = `${fm[folding]} ${line.trim()}`.trim()
      continue
    }
    folding = null
    if (!line.trim() || line.startsWith('#')) continue
    const m = line.match(/^([a-z_]+):\s*(.*)$/)
    if (!m) {
      fail(file, `cannot read frontmatter line '${line}'. Use 'key: value'.`)
      continue
    }
    const [, key, value] = m
    if (value === '>-' || value === '>' || value === '|') {
      fm[key] = ''
      folding = key
    } else {
      fm[key] = value.replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  return { fm, body: raw.slice(end + 5) }
}

function parseList(value) {
  const m = typeof value === 'string' ? value.match(/^\[(.*)\]$/) : null
  if (!m) return null
  return m[1].split(',').map((s) => s.trim()).filter(Boolean)
}

const versionCache = new Map()
/** Category and element ids of a schema version, or null when it doesn't exist. */
function loadVersion(version) {
  if (versionCache.has(version)) return versionCache.get(version)
  const m = version.match(VERSION_RE)
  const dir = m ? join(SCHEMAS_DIR, m[1], m[2]) : null
  let result = null
  if (dir && existsSync(dir)) {
    const ids = (sub) => {
      const out = new Set()
      const path = join(dir, sub)
      if (!existsSync(path)) return out
      for (const f of readdirSync(path)) {
        if (!f.endsWith('.yaml')) continue
        const id = readFileSync(join(path, f), 'utf8').match(/^id:\s*(\S+)\s*$/m)?.[1]
        if (id) out.add(id)
      }
      return out
    }
    result = { name: version, categories: ids('categories'), elements: ids('elements') }
  }
  versionCache.set(version, result)
  return result
}

function listProposals(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, d.name)
    if (d.isDirectory()) out.push(...listProposals(full))
    else if (d.isFile() && d.name.endsWith('.md') && d.name !== 'README.md') out.push(full)
  }
  return out.sort()
}

const openIds = new Map()
const files = listProposals(ELEMENTS_DIR)
for (const file of files) {
  const name = file.split('/').pop()
  const open = dirname(file) === ELEMENTS_DIR
  if (!FILE_RE.test(name)) {
    fail(file, 'name the file <YYYY-MM-DD>-<kebab-case-slug>.md, e.g. 2026-12-18-hallucination-check.md.')
  }
  const parsed = parse(readFileSync(file, 'utf8'), file)
  if (!parsed) continue
  const { fm, body } = parsed

  for (const key of REQUIRED) {
    if (fm[key] === undefined || fm[key] === '') fail(file, `frontmatter is missing '${key}'.`)
  }
  for (const key of Object.keys(fm)) {
    if (!KNOWN.has(key)) fail(file, `unknown frontmatter field '${key}'. Known fields: ${[...KNOWN].join(', ')}.`)
  }
  if (fm.kind && fm.kind !== 'element-suggestion') fail(file, `'kind' must be 'element-suggestion', got '${fm.kind}'.`)
  if (!/^##\s+Why DTPR needs this\s*$/m.test(body)) fail(file, "add a '## Why DTPR needs this' section to the body.")

  if (fm.proposed_id && !ID_RE.test(fm.proposed_id)) {
    fail(file, `'proposed_id' must be snake_case (lowercase letters, digits, underscores), got '${fm.proposed_id}'.`)
  }
  const closest = parseList(fm.closest_existing)
  if (fm.closest_existing && closest === null) {
    fail(file, "'closest_existing' must be a list like [element_a, element_b], or [] when none came close.")
  }

  if (!fm.schema_version) continue
  if (!VERSION_RE.test(fm.schema_version)) {
    fail(file, `schema_version '${fm.schema_version}' must be <type>@<YYYY-MM-DD>[-beta].`)
    continue
  }
  // Accepted and declined files are records: their schema_version says
  // what the gap was found against, and that beta may since have been
  // promoted (renamed) by schema:promote. Shape only.
  if (!open) continue
  // An open suggestion is checked against the version it names or, once
  // schema:promote has renamed that beta, against the stable version it
  // became. The file keeps the version it was written against.
  const version = loadVersion(fm.schema_version) ?? loadVersion(fm.schema_version.replace(/-beta$/, ''))
  if (!version) {
    fail(file, `schema_version '${fm.schema_version}' is not a version under api/schemas/, and was not promoted to one.`)
    continue
  }
  if (fm.category_id && !version.categories.has(fm.category_id)) {
    fail(file, `category '${fm.category_id}' is not in ${version.name}. Categories: ${[...version.categories].sort().join(', ')}.`)
  }
  for (const id of closest ?? []) {
    if (!version.elements.has(id)) fail(file, `closest_existing names '${id}', which is not an element of ${version.name}.`)
  }
  if (fm.proposed_id) {
    if (version.elements.has(fm.proposed_id)) {
      fail(file, `'${fm.proposed_id}' is already an element of ${version.name}. If it covers the concept, no suggestion is needed; if not, propose a different id.`)
    }
    const other = openIds.get(fm.proposed_id)
    if (other) fail(file, `'${fm.proposed_id}' is also proposed by ${relative(REPO_ROOT, other)}. Merge the two, or pick a different id.`)
    else openIds.set(fm.proposed_id, file)
  }
}

if (failures.length > 0) {
  console.error('proposals check FAILED:')
  for (const f of failures) console.error(`  - ${f}`)
  process.exit(1)
}
console.log(`proposals check passed: ${files.length} element suggestion${files.length === 1 ? '' : 's'}.`)
