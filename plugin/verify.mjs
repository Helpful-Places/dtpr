#!/usr/bin/env node
/**
 * Offline conformance check for the DTPR plugins (plugin/<name>/), their
 * skills, eval sets, and research corpus.
 *
 * Runs as `node plugin/verify.mjs` (`pnpm test:plugin`) from the repo root.
 * Intentionally uses only Node builtins so it can run without installing
 * plugin-specific deps (the plugins are not pnpm workspace packages).
 *
 * Every directory under plugin/ with a .claude-plugin/plugin.json is a
 * plugin. Today: `dtpr` (for people deploying DTPR) and `dtpr-studio` (for
 * maintainers working on DTPR itself).
 *
 * Checks, per plugin:
 *   1. Each SKILL.md parses and has required YAML frontmatter
 *      (`name`, `description`) with non-empty values and a non-empty body,
 *      and `name` matches the skill's directory. Description is also capped
 *      at 1024 characters — Claude Desktop's hard limit on skill upload — so
 *      a regression here is caught before it ships.
 *   2. Each eval set parses as JSON and has `should_trigger` +
 *      `should_not_trigger` arrays with unique `id` fields and non-empty
 *      `prompt` strings, and names a skill of its own plugin.
 *   3. Every MCP tool name that appears in a SKILL.md body still exists
 *      in the live MCP tool registry (read from api/src/mcp/tools.ts and
 *      api/src/mcp/tools/*.ts), or is one of Clarable's (CLARABLE_TOOLS,
 *      below) in a plugin that registers Clarable's server.
 *   4. Research corpus entries (in a plugin that has research/) match the
 *      YYYY-MM-DDThhmm-<slug>.md naming convention and carry required
 *      frontmatter with a closed `authority_tier` enum, ISO 8601 dates,
 *      and a non-empty `applicability_tags` list.
 *   5. research/INDEX.md has the expected header, every data row
 *      references an existing entry file, and (when git history is
 *      available) the file was modified append-only against the merge
 *      base with origin/main.
 *   6. Plugin version is coherent across `plugin.json`, the `.mcp.json`
 *      `User-Agent`, the CHANGELOG heading, and the install-doc download
 *      URL on dtpr.io.
 *   7. When git history is available, any PR that touches a plugin's
 *      `skills/`, `.mcp.json`, or `references/` must also bump that
 *      plugin's version relative to origin/main.
 *
 * Checks across plugins:
 *   8. A skill name belongs to one plugin, except the SHARED paths, which
 *      `dtpr` copies from `dtpr-studio` (`pnpm sync:skills`) and must match
 *      byte for byte.
 *   9. Every backticked `dtpr-…` skill name in a SKILL.md names a skill
 *      that exists, and the `dtpr` plugin's own skills never route to a
 *      skill only `dtpr-studio` has: a deployer cannot run them.
 *  10. Every cross-sibling should_not_trigger entry (id prefixed with
 *      `cross-sibling:<sibling-skill>:<positive-id>`) has a matching
 *      `should_trigger` entry on the named sibling skill, in either plugin.
 *  11. The MCP prompts bundle holds exactly one entry per skill and per
 *      reference across both plugins.
 *
 * Exits 0 on success, 1 on any failure, with a human-readable
 * explanation of what failed and where.
 */

import { execSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { citedReferences } from './sync-shared.mjs'

const PLUGINS_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = dirname(PLUGINS_DIR)
const TOOLS_SRC = join(REPO_ROOT, 'api', 'src', 'mcp', 'tools.ts')
const TOOLS_DIR = join(REPO_ROOT, 'api', 'src', 'mcp', 'tools')
const PROMPTS_BUNDLE_PATH = join(
  REPO_ROOT,
  'api',
  'src',
  'mcp',
  'prompts',
  'skills.generated.ts',
)
// The research INDEX moved from plugin/dtpr/ to plugin/dtpr-studio/ in the
// 1.0.0 split. The append-only check reads whichever path the merge base has.
const INDEX_RELPATHS_AT_BASE = (pluginName) => [
  `plugin/${pluginName}/research/INDEX.md`,
  'plugin/dtpr/research/INDEX.md',
]

// What `dtpr` copies from `dtpr-studio` (plugin/sync-shared.mjs). Paths are
// relative to a plugin root.
const SHARED_SOURCE = 'dtpr-studio'
const SHARED_COPY = 'dtpr'
const SHARED = ['skills/dtpr-comprehension-audit', 'references']

// Microsoft 365 Copilot refuses a skill whose SKILL.md is 20,000 characters or
// more. The deployer plugin's skills have to install there; dtpr-studio's are
// for maintainers in Claude Code, so they are not held to it.
const SKILL_SIZE_LIMIT = 20000
const SKILL_SIZE_LIMITED = ['dtpr']

const INSTALL_DOC_PATH = join(REPO_ROOT, 'apps', 'web', 'content', 'docs', 'developers', '5.agent-skills', '1.install.md')

// Claude Desktop's skill-upload UI rejects descriptions longer than this.
// Surfacing the cap here means a regression fails the offline conformance
// check rather than bouncing at install time on someone's laptop.
const DESCRIPTION_LIMIT = 1024

// The tools of Clarable's MCP server (https://api.clarable.com/mcp), which
// `dtpr-publish` drives. That server lives in another repository
// (Helpful-Places/hp-app), so its names cannot be read from source here.
//
// This list is a contract between the two repositories, kept identical by
// hand. hp-app holds the same names in
// apps/api/spec/fixtures/mcp/clarable_tools.json, and its request spec
// (spec/requests/mcp_spec.rb) asserts the server lists exactly those.
//
// What each side's test catches: here, a skill that names a tool this list
// does not have; there, a server whose tools differ from its fixture. What
// neither catches: a rename made in hp-app, fixture and all, with this list
// left alone. Nothing reads across the two repositories, so a rename is one
// piece of work with a change on each side. Keep the order: everyone signed
// in, then a Customer's Inventory.
const CLARABLE_TOOLS = [
  'whoami',
  'create_disclosure',
  'list_disclosures',
  'delete_disclosure',
  'list_technologies',
  'get_technology',
  'create_technology',
  'update_technology',
  'set_technology_published',
]

// Bumping is required when any of these paths change. CHANGELOG /
// README / docs-only PRs are exempt — they describe work, they aren't
// the work itself.
const BUMP_TRIGGERING_PATHS = (pluginName) => [
  `plugin/${pluginName}/skills/`,
  `plugin/${pluginName}/.mcp.json`,
  `plugin/${pluginName}/references/`,
]

const AUTHORITY_TIER_ENUM = [
  'primary-source',
  'peer-reviewed',
  'standards-body',
  'regulatory-text',
  'industry-report',
  'engineering-postmortem',
  'secondary-commentary',
  'speculative',
]
const AUTHORITY_TIER_SET = new Set(AUTHORITY_TIER_ENUM)

const CORPUS_SLUG_RE = /^\d{4}-\d{2}-\d{2}T\d{4}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const EXPECTED_INDEX_HEADER =
  '| slug | title | applicability_tags | authority_tier | date_accessed | recheck_after |'

const CORPUS_FRONTMATTER_KNOWN = new Set([
  'source',
  'date_accessed',
  'authority_tier',
  'applicability_tags',
  'recheck_after',
  'supersedes',
  'superseded_by',
  'content_hash',
])
// Substrings that indicate a frontmatter key is a typo of a known field.
const CORPUS_TYPO_HINTS = [
  'authority',
  'applicability',
  'source',
  'date_access',
  'recheck',
  'supersede',
  'content_hash',
]

/** Collect failures instead of exiting early so a single run surfaces everything that's broken. */
const failures = []
const warnings = []
const fail = (msg) => failures.push(msg)
const warn = (msg) => warnings.push(msg)

function parseFrontmatter(markdown, filePath) {
  if (!markdown.startsWith('---\n')) {
    fail(`${filePath}: missing YAML frontmatter (file must start with '---').`)
    return null
  }
  const end = markdown.indexOf('\n---\n', 4)
  if (end === -1) {
    fail(`${filePath}: unterminated YAML frontmatter (missing closing '---').`)
    return null
  }
  const block = markdown.slice(4, end)
  const body = markdown.slice(end + 5)
  const fm = {}
  for (const line of block.split('\n')) {
    if (!line || line.startsWith('#')) continue
    const match = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/)
    if (!match) continue
    fm[match[1]] = match[2].trim()
  }
  return { frontmatter: fm, body }
}

/**
 * Parse a bracketed YAML-flow-style array like `[a, b, c]`. Returns an array
 * of trimmed strings, or null if the input does not match that shape.
 */
function parseBracketedArray(raw) {
  if (typeof raw !== 'string') return null
  const m = raw.match(/^\[(.*)\]$/)
  if (!m) return null
  const inner = m[1].trim()
  if (inner === '') return []
  return inner
    .split(',')
    .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
    .filter(Boolean)
}

function verifySkill(skillDir) {
  const skillPath = join(skillDir, 'SKILL.md')
  let raw
  try {
    raw = readFileSync(skillPath, 'utf8')
  } catch (e) {
    fail(`${skillPath}: missing or unreadable (${e.message}).`)
    return null
  }

  const parsed = parseFrontmatter(raw, skillPath)
  if (!parsed) return null

  const { frontmatter, body } = parsed
  for (const key of ['name', 'description']) {
    if (!frontmatter[key] || frontmatter[key].length === 0) {
      fail(`${skillPath}: frontmatter is missing non-empty '${key}'.`)
    }
  }
  if (body.trim().length === 0) {
    fail(`${skillPath}: body is empty.`)
  }
  if (frontmatter.name && frontmatter.name !== basename(skillDir)) {
    fail(`${skillPath}: frontmatter name '${frontmatter.name}' does not match its directory '${basename(skillDir)}'.`)
  }
  if (frontmatter.description && frontmatter.description.length > DESCRIPTION_LIMIT) {
    fail(
      `${skillPath}: description is ${frontmatter.description.length} chars, exceeds Claude Desktop's ${DESCRIPTION_LIMIT}-char cap. Trim the description before shipping — the routing-to-siblings block is the usual fat; sibling routing belongs in the body, not the description.`,
    )
  }

  return { path: skillPath, body, frontmatter }
}

function verifyPluginVersionCoherence(plugin) {
  const PLUGIN_MANIFEST_PATH = join(plugin.root, '.claude-plugin', 'plugin.json')
  const MCP_CONFIG_PATH = join(plugin.root, '.mcp.json')
  const CHANGELOG_PATH = join(plugin.root, 'CHANGELOG.md')
  // Read the canonical version from plugin.json. If that fails, the rest
  // of this check has no anchor — fail and bail.
  let manifest
  try {
    manifest = JSON.parse(readFileSync(PLUGIN_MANIFEST_PATH, 'utf8'))
  } catch (e) {
    fail(`${PLUGIN_MANIFEST_PATH}: cannot read or parse plugin manifest (${e.message}).`)
    return null
  }
  const version = manifest.version
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+/.test(version)) {
    fail(`${PLUGIN_MANIFEST_PATH}: 'version' must be a SemVer string, got ${JSON.stringify(version)}.`)
    return null
  }

  // .mcp.json's User-Agent should track the plugin version so api.dtpr.io
  // can see which plugin build hit it.
  try {
    const mcp = JSON.parse(readFileSync(MCP_CONFIG_PATH, 'utf8'))
    const ua = mcp?.dtpr?.headers?.['User-Agent']
    const expectedUa = `${plugin.name}-claude-plugin/${version}`
    if (ua !== expectedUa) {
      fail(
        `${MCP_CONFIG_PATH}: User-Agent header is ${JSON.stringify(ua)}, expected ${JSON.stringify(expectedUa)} to match plugin.json version.`,
      )
    }
    // The Clarable server signs people in with OAuth, started by the host
    // from the server's 401. A static Authorization header would be sent in
    // its place and stop the sign-in from ever starting; a non-https URL
    // would send the token in the clear.
    const clarable = mcp?.clarable
    plugin.registersClarable = Boolean(clarable)
    if (!clarable) {
      // Only a plugin whose skills drive Clarable registers it; checked in verifyToolReferences.
    } else if (clarable.type !== 'http' || !/^https:\/\/[^/]+\/mcp$/.test(clarable.url ?? '')) {
      fail(`${MCP_CONFIG_PATH}: 'clarable' must be an http server with an https://…/mcp url, got ${JSON.stringify(clarable)}.`)
    } else if (Object.keys(clarable.headers ?? {}).some((h) => h.toLowerCase() === 'authorization')) {
      fail(`${MCP_CONFIG_PATH}: 'clarable' must not set an Authorization header; the host signs in with OAuth.`)
    }
  } catch (e) {
    fail(`${MCP_CONFIG_PATH}: cannot read or parse MCP config (${e.message}).`)
  }

  // CHANGELOG must have a heading for this version. If a contributor
  // bumped without adding release notes, that's a regression we want to
  // catch before merge — the changelog is the only place future-us can
  // reconstruct what the bump meant.
  try {
    const changelog = readFileSync(CHANGELOG_PATH, 'utf8')
    const headingRe = new RegExp(`^##\\s+${version.replace(/[.+]/g, '\\$&')}(?:\\s|$)`, 'm')
    if (!headingRe.test(changelog)) {
      fail(
        `${CHANGELOG_PATH}: no '## ${version}' heading found. Add a changelog entry for the bump so the version is reconstructable from this file.`,
      )
    }
  } catch (e) {
    fail(`${CHANGELOG_PATH}: cannot read changelog (${e.message}).`)
  }

  // Install doc's bundled-zip section must point at the current version
  // — otherwise the download links 404 after a bump. The site's
  // build-skills script also warns on this; this check makes it a hard
  // failure so a bumped PR can't ship with stale URLs.
  try {
    const installDoc = readFileSync(INSTALL_DOC_PATH, 'utf8')
    if (!installDoc.includes(`/skills/${plugin.name}/${version}/`)) {
      fail(
        `${INSTALL_DOC_PATH}: bundled-zip section does not reference /skills/${plugin.name}/${version}/. Update the download URLs to match the bumped ${plugin.name} version.`,
      )
    }
  } catch (e) {
    // Install doc lives in apps/web, which may not be present in every
    // checkout (e.g. a shallow plugin-only clone). Warn rather than
    // fail in that case.
    warn(`${INSTALL_DOC_PATH}: cannot read install doc; skipping version-URL check (${e.message}).`)
  }

  return version
}

function verifyPluginVersionBumped(plugin, currentVersion) {
  if (!currentVersion) return // upstream check already failed
  const bumpPaths = BUMP_TRIGGERING_PATHS(plugin.name)

  // Compute the merge base with origin/main. Same protocol as the
  // INDEX.md append-only check: if git context isn't available
  // (offline checkout, no remote), warn and skip rather than fail.
  let base
  try {
    base = execSync('git merge-base origin/main HEAD', {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
  } catch {
    warn('git merge-base origin/main unavailable; skipping plugin-version bump check.')
    return
  }
  if (!base) return

  let changedFiles
  try {
    changedFiles = execSync(`git diff --name-only ${base}..HEAD`, {
      cwd: REPO_ROOT,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
  } catch (e) {
    warn(`git diff against merge base failed; skipping plugin-version bump check (${e.message}).`)
    return
  }

  const triggered = changedFiles.some((f) =>
    bumpPaths.some((p) => (p.endsWith('/') ? f.startsWith(p) : f === p)),
  )
  if (!triggered) return

  let baseVersion
  try {
    const baseManifest = execSync(
      `git show ${base}:plugin/${plugin.name}/.claude-plugin/plugin.json`,
      { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'ignore'] },
    ).toString()
    baseVersion = JSON.parse(baseManifest).version
  } catch {
    // The plugin did not exist at the merge base: a new plugin has no
    // version to bump from.
    return
  }

  if (baseVersion === currentVersion) {
    fail(
      `plugin/${plugin.name}: plugin.json version is still ${currentVersion} relative to origin/main, but this PR changes ${bumpPaths.join(', ')} content. Bump the version (and add a CHANGELOG entry + sync the install-doc download URL) before merging.`,
    )
  }
}

function verifyEvalSet(plugin, evalFile) {
  const evalPath = join(plugin.root, 'evals', evalFile)
  const skillDirNames = plugin.skillNames
  let data
  try {
    data = JSON.parse(readFileSync(evalPath, 'utf8'))
  } catch (e) {
    fail(`${evalPath}: invalid JSON (${e.message}).`)
    return null
  }
  // Orphaned eval set — the skill it's associated with was renamed or deleted.
  if (typeof data.skill === 'string' && !skillDirNames.has(data.skill)) {
    fail(
      `${evalPath}: 'skill' field '${data.skill}' does not match any skill directory in plugin/${plugin.name}/skills.`,
    )
  }
  for (const key of ['should_trigger', 'should_not_trigger']) {
    const arr = data[key]
    if (!Array.isArray(arr) || arr.length === 0) {
      fail(`${evalPath}: '${key}' must be a non-empty array.`)
      continue
    }
    const ids = new Set()
    for (const entry of arr) {
      if (typeof entry !== 'object' || entry === null) {
        fail(`${evalPath}: '${key}' contains a non-object entry.`)
        continue
      }
      if (!entry.id || ids.has(entry.id)) {
        fail(`${evalPath}: '${key}' entry is missing 'id' or has a duplicate id.`)
      } else {
        ids.add(entry.id)
      }
      if (typeof entry.prompt !== 'string' || entry.prompt.length === 0) {
        fail(`${evalPath}: '${key}' entry '${entry.id ?? '?'}' is missing a non-empty 'prompt'.`)
      }
    }
  }
  return { path: evalPath, file: evalFile, data }
}

function loadMcpToolNames() {
  const names = new Set()
  const sources = [TOOLS_SRC]
  try {
    const entries = readdirSync(TOOLS_DIR, { withFileTypes: true })
    for (const e of entries) {
      if (e.isFile() && e.name.endsWith('.ts')) sources.push(join(TOOLS_DIR, e.name))
    }
  } catch (e) {
    // TOOLS_DIR missing is fine — only tools.ts registrations matter then.
  }
  for (const src of sources) {
    let content
    try {
      content = readFileSync(src, 'utf8')
    } catch (e) {
      fail(`${src}: cannot read MCP tool source (${e.message}).`)
      continue
    }
    // Match: descriptor: { name: 'foo', ...  }  (single- or double-quoted.)
    const re = /descriptor:\s*\{\s*name:\s*['"]([a-z_][a-z0-9_]*)['"]/g
    for (const m of content.matchAll(re)) names.add(m[1])
  }
  if (names.size === 0) {
    fail(`${TOOLS_SRC}: no MCP tool names extracted (regex drift?).`)
  }
  return names
}

function verifyToolReferences(plugin, skills, toolNames) {
  // Skill bodies use markdown code-span backticks for tool names.
  // Accept any token matching MCP tool naming (`[a-z_][a-z0-9_]*`) inside
  // backticks, then filter for tokens that *look like* tool names (snake_case
  // with no dots or slashes). Flag when such a token is not in the registry.
  //
  // Scope: only SKILL.md bodies. research/*.md and references/*.md are free
  // to use snake_case domain terms without tripping drift detection.
  const knownNonTools = new Set([
    'fix_hint',
    'fix_hints',
    'content_hash',
    'category_id',
    'category_ids',
    'element_id',
    'element_ids',
    'is_ai',
    'is_mcp',
    'next_cursor',
    'is_error',
    'ok',
    'datachain_type',
    'datachain_instance',
    'schema_json',
    'on',
    'off',
    'tools_list',
    'r2_bucket',
    'x_robots_tag',
    // Corpus / domain terms that may appear in SKILL.md prose.
    'applicability_tags',
    'authority_tier',
    'recheck_after',
    'date_accessed',
    'superseded_by',
    'rubric_version',
    'template_version',
    'icon_variants',
    // Element- / symbol-tier domain terms that appear in SKILL.md prose
    // (element ids, symbol ids, schema field names) — not MCP tools.
    'symbol_id',
    'cloud_storage',
    // Schema structural axes referenced from skill prose. `element_context`
    // is the category-level discriminator block; `context_type_id` is its
    // instance-side counterpart on InstanceElement. Surfaced in prose so
    // authors recognize the obligation.
    'element_context',
    'context_type_id',
    // Category ids that carry an `element_context` in current beta schemas.
    'functional_modes',
    'input_dataset',
    'output_dataset',
    // `accountable` is a single-word category id; excluded by the
    // includes('_') guard above, no entry needed here.
    // Context values shipped with those categories.
    'human_decides',
    'human_executes',
    'human_oversees',
    'de_identified',
    // `autonomous`, `pseudonymous`, `identifiable`, `vendor`, `deployer`
    // are single-word context values; the includes('_') guard already
    // skips them.
    // Retired skill id appears in handoff prose during the transition.
    'schema_new',
    // Authoring-provenance schema fields surfaced in SKILL.md prose
    // (DatachainInstance.authoring_provenance and ResolvedDatachainInstance
    // structural fields). These are field names / validator error codes,
    // not MCP tools.
    'authoring_provenance',
    'element_provenance',
    'element_provenance_unknown_element',
    'source_references',
    'variable_rationale',
    'variable_rationale_unknown_variable',
    'schema_snapshot',
    'suggested_elements',
    'schema_version',
    'created_at',
    'generated_at',
    // Arguments and fields of Clarable's tools named in `dtpr-publish` prose.
    'accept_terms',
    'updated_at',
    'if_updated_at',
    // Review states reported by `get_translation_status`.
    'localized_text',
    'machine_draft',
    'machine_reviewed',
    'human_reviewed',
    // Element-suggestion proposal fields (proposals/elements/).
    'proposed_id',
    'title_en',
    'description_en',
    'closest_existing',
    'system_class',
    'submitted_via',
    'element_suggestion',
  ])
  for (const { path, body } of skills) {
    const backtickTokens = [...body.matchAll(/`([a-z_][a-z0-9_]*)`/g)].map((m) => m[1])
    for (const tok of backtickTokens) {
      if (knownNonTools.has(tok)) continue
      if (!tok.includes('_')) continue // single-word tokens (`ok`, `beta`) — likely not tool names
      if (toolNames.has(tok)) continue
      if (CLARABLE_TOOLS.includes(tok)) {
        if (!plugin.registersClarable) {
          fail(`${path}: names Clarable's tool \`${tok}\`, but plugin/${plugin.name}/.mcp.json does not register Clarable's server.`)
        }
        continue
      }
      fail(
        `${path}: backticked token \`${tok}\` looks like an MCP tool name but is not registered in ${TOOLS_SRC} and is not one of CLARABLE_TOOLS.`,
      )
    }
  }
}

function verifyCorpusEntry(entryPath, fileName) {
  if (!CORPUS_SLUG_RE.test(fileName)) {
    fail(
      `${entryPath}: filename does not match YYYY-MM-DDThhmm-<kebab-slug>.md convention.`,
    )
    return
  }
  let raw
  try {
    raw = readFileSync(entryPath, 'utf8')
  } catch (e) {
    fail(`${entryPath}: missing or unreadable (${e.message}).`)
    return
  }
  const parsed = parseFrontmatter(raw, entryPath)
  if (!parsed) return
  const { frontmatter } = parsed

  for (const key of ['source', 'date_accessed', 'authority_tier', 'applicability_tags']) {
    if (!frontmatter[key] || frontmatter[key].length === 0) {
      fail(`${entryPath}: frontmatter is missing non-empty '${key}'.`)
    }
  }
  if (frontmatter.date_accessed && !ISO_DATE_RE.test(frontmatter.date_accessed)) {
    fail(`${entryPath}: 'date_accessed' must be ISO 8601 YYYY-MM-DD (got '${frontmatter.date_accessed}').`)
  }
  if (frontmatter.recheck_after && !ISO_DATE_RE.test(frontmatter.recheck_after)) {
    fail(`${entryPath}: 'recheck_after' must be ISO 8601 YYYY-MM-DD (got '${frontmatter.recheck_after}').`)
  }
  if (frontmatter.authority_tier && !AUTHORITY_TIER_SET.has(frontmatter.authority_tier)) {
    fail(
      `${entryPath}: 'authority_tier' must be one of: ${AUTHORITY_TIER_ENUM.join(', ')} (got '${frontmatter.authority_tier}').`,
    )
  }
  if (frontmatter.applicability_tags) {
    const tags = parseBracketedArray(frontmatter.applicability_tags)
    if (tags === null) {
      fail(
        `${entryPath}: 'applicability_tags' must be a bracketed list like [tag1, tag2].`,
      )
    } else if (tags.length === 0) {
      fail(`${entryPath}: 'applicability_tags' must be non-empty.`)
    }
  }

  // Surface misspellings of known fields; leave unrelated extensions alone.
  for (const key of Object.keys(frontmatter)) {
    if (CORPUS_FRONTMATTER_KNOWN.has(key)) continue
    if (CORPUS_TYPO_HINTS.some((hint) => key.includes(hint))) {
      fail(`${entryPath}: unknown frontmatter key '${key}' — possible typo of a known field.`)
    }
  }
}

function listCorpusEntries(RESEARCH_DIR) {
  let entries
  try {
    entries = readdirSync(RESEARCH_DIR, { withFileTypes: true })
  } catch (e) {
    return []
  }
  return entries
    .filter((e) => e.isFile() && e.name.endsWith('.md'))
    .filter((e) => e.name !== 'README.md' && e.name !== 'INDEX.md')
    .filter((e) => !e.name.startsWith('_')) // privacy-sensitive entries are gitignored
    .map((e) => ({ path: join(RESEARCH_DIR, e.name), name: e.name }))
}

function verifyIndex(plugin, indexPath, knownEntryFileNames) {
  const RESEARCH_DIR = dirname(indexPath)
  let raw
  try {
    raw = readFileSync(indexPath, 'utf8')
  } catch (e) {
    fail(`${indexPath}: missing or unreadable (${e.message}).`)
    return
  }
  const lines = raw.split('\n')
  const headerIdx = lines.findIndex((l) => l.trim() === EXPECTED_INDEX_HEADER)
  if (headerIdx === -1) {
    fail(
      `${indexPath}: missing expected header row '${EXPECTED_INDEX_HEADER}'.`,
    )
    return
  }
  // The separator row immediately follows; body rows start at headerIdx + 2.
  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i].trim()
    if (!line) continue
    if (!line.startsWith('|')) continue
    // Strip leading and trailing `|`, then split.
    const cells = line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim())
    if (cells.length === 0 || !cells[0]) continue
    const slug = cells[0]
    if (!CORPUS_SLUG_RE.test(slug)) {
      fail(`${indexPath}: row references slug '${slug}' that does not match corpus naming convention.`)
      continue
    }
    if (!knownEntryFileNames.has(slug)) {
      fail(`${indexPath}: row references slug '${slug}' but no matching file exists in ${RESEARCH_DIR}.`)
    }
  }
  verifyIndexAppendOnly(plugin, indexPath, raw)
}

function verifyIndexAppendOnly(plugin, indexPath, current) {
  let base
  try {
    base = execSync('git merge-base origin/main HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim()
  } catch {
    warn(`${indexPath}: git merge-base origin/main unavailable; skipping append-only check.`)
    return
  }
  if (!base) {
    warn(`${indexPath}: empty merge-base; skipping append-only check.`)
    return
  }
  let baseContent
  for (const relpath of INDEX_RELPATHS_AT_BASE(plugin.name)) {
    try {
      baseContent = execSync(`git show ${base}:${relpath}`, {
        stdio: ['ignore', 'pipe', 'ignore'],
      }).toString()
      break
    } catch {
      // Not at this path at the merge base; try the next.
    }
  }
  // File did not exist at base — new file, nothing to enforce.
  if (baseContent === undefined) return
  if (!current.startsWith(baseContent)) {
    fail(
      `${indexPath}: not append-only. Base content at merge-base ${base.slice(0, 7)} is not a byte-prefix of the current file.`,
    )
  }
}

function verifyEvalSymmetry(evalSets, skillDirNames) {
  // Build: skillName → Set of should_trigger ids
  const positives = new Map()
  for (const set of evalSets) {
    const skill = set.data.skill
    if (typeof skill !== 'string') continue
    const ids = new Set((set.data.should_trigger || []).map((e) => e.id).filter(Boolean))
    positives.set(skill, ids)
  }
  for (const set of evalSets) {
    const selfSkill = set.data.skill
    for (const entry of set.data.should_not_trigger || []) {
      if (!entry.id || typeof entry.id !== 'string') continue
      if (!entry.id.startsWith('cross-sibling:')) continue
      const parts = entry.id.split(':')
      if (parts.length < 3) {
        fail(
          `${set.path}: cross-sibling id '${entry.id}' must be of the form 'cross-sibling:<sibling-skill>:<matching-positive-id>'.`,
        )
        continue
      }
      const sibling = parts[1]
      const positiveId = parts.slice(2).join(':')
      if (!sibling) {
        fail(`${set.path}: cross-sibling id '${entry.id}' missing sibling slug.`)
        continue
      }
      if (!positiveId) {
        fail(`${set.path}: cross-sibling id '${entry.id}' missing matching positive id.`)
        continue
      }
      if (sibling === selfSkill) {
        fail(
          `${set.path}: cross-sibling target '${sibling}' is the same skill as this eval file.`,
        )
        continue
      }
      if (!skillDirNames.has(sibling)) {
        fail(
          `${set.path}: cross-sibling target '${sibling}' does not match any skill directory.`,
        )
        continue
      }
      const siblingPositives = positives.get(sibling)
      if (!siblingPositives || siblingPositives.size === 0) {
        fail(
          `${set.path}: cross-sibling target '${sibling}' has no should_trigger entries to match against.`,
        )
        continue
      }
      if (!siblingPositives.has(positiveId)) {
        fail(
          `${set.path}: cross-sibling id '${entry.id}' has no matching should_trigger id '${positiveId}' in ${sibling}'s eval file.`,
        )
      }
    }
  }
}

/**
 * Verify the MCP prompts bundle (api/src/mcp/prompts/skills.generated.ts)
 * lists one entry per skill and one per references/*.md, across every
 * plugin (the shared copies count once). Catches drift when a new skill or
 * reference lands without re-running `pnpm --filter ./api bundle:skills`.
 *
 * The bundle is a generated TS module that calls
 * `JSON.stringify({...})` on each entry's `name`/`description`/`body`,
 * so we can extract the names with a simple `name: "..."` regex.
 */
function verifyPromptsBundle(plugins) {
  let raw
  try {
    raw = readFileSync(PROMPTS_BUNDLE_PATH, 'utf8')
  } catch {
    fail(
      `${PROMPTS_BUNDLE_PATH}: missing or unreadable. Run \`pnpm --filter ./api bundle:skills\` to regenerate.`,
    )
    return
  }
  const nameRe = /name:\s*"([a-z][a-z0-9_-]*)"/g
  const bundledNames = new Set()
  for (const m of raw.matchAll(nameRe)) bundledNames.add(m[1])
  if (bundledNames.size === 0) {
    fail(`${PROMPTS_BUNDLE_PATH}: no prompt entries found (regex drift?).`)
    return
  }

  const expected = new Set()
  for (const plugin of plugins) {
    for (const skillName of plugin.skillNames) expected.add(skillName)
    let referenceFiles
    try {
      referenceFiles = readdirSync(join(plugin.root, 'references')).filter((f) => f.endsWith('.md'))
    } catch {
      referenceFiles = []
    }
    for (const refFile of referenceFiles) expected.add(`dtpr-references-${refFile.replace(/\.md$/, '')}`)
  }

  for (const name of expected) {
    if (!bundledNames.has(name)) {
      fail(
        `${PROMPTS_BUNDLE_PATH}: missing entry '${name}'. Run \`pnpm --filter ./api bundle:skills\` to regenerate.`,
      )
    }
  }
  // Bundle entries that don't correspond to a skill directory or
  // references file are stale — flag so they get cleaned up rather
  // than silently shipped.
  for (const bundled of bundledNames) {
    if (!expected.has(bundled)) {
      fail(
        `${PROMPTS_BUNDLE_PATH}: stale entry '${bundled}' has no matching skill directory or reference file. Run \`pnpm --filter ./api bundle:skills\` to regenerate.`,
      )
    }
  }
}

/** Every file under `dir`, as paths relative to it. */
function listFilesRecursive(dir, base = dir) {
  const out = []
  for (const d of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, d.name)
    if (d.isDirectory()) out.push(...listFilesRecursive(full, base))
    else if (d.isFile()) out.push(relative(base, full))
  }
  return out.sort()
}

/**
 * A skill name belongs to one plugin, except the SHARED paths, which the
 * copy plugin holds byte-for-byte as the source plugin has them.
 */
/**
 * Every skill carries the reference files it cites, so it works when
 * installed on its own: `references/<file>.md` in a SKILL.md needs
 * skills/<skill>/references/<file>.md, identical to the source in
 * plugin/dtpr-studio/references/, and nothing else in that folder.
 * `pnpm sync:skills` writes them. Also holds the deployer plugin's skills to
 * Microsoft 365 Copilot's size limit.
 */
function verifySkillBundles(plugins) {
  const sourceDir = join(PLUGINS_DIR, SHARED_SOURCE, 'references')
  for (const plugin of plugins) {
    for (const skill of plugin.skills ?? []) {
      const skillDir = dirname(skill.path)
      const rel = relative(REPO_ROOT, skillDir)
      const raw = readFileSync(skill.path, 'utf8')
      if (SKILL_SIZE_LIMITED.includes(plugin.name) && raw.length >= SKILL_SIZE_LIMIT) {
        fail(
          `${rel}/SKILL.md: ${raw.length} characters. Microsoft 365 Copilot refuses a skill of ${SKILL_SIZE_LIMIT} or more; shorten it.`,
        )
      }
      const cited = citedReferences(raw)
      const bundled = existsSync(join(skillDir, 'references'))
        ? readdirSync(join(skillDir, 'references')).sort()
        : []
      for (const file of cited) {
        if (!bundled.includes(file)) {
          fail(`${rel}: cites references/${file} but does not carry it. Run \`pnpm sync:skills\`.`)
        } else if (
          readFileSync(join(skillDir, 'references', file), 'utf8') !== readFileSync(join(sourceDir, file), 'utf8')
        ) {
          fail(`${rel}/references/${file} differs from plugin/${SHARED_SOURCE}/references/${file}. Run \`pnpm sync:skills\`.`)
        }
      }
      for (const file of bundled) {
        if (!cited.includes(file)) {
          fail(`${rel}/references/${file}: not cited by the skill. Run \`pnpm sync:skills\`.`)
        }
      }
    }
  }
}

function verifySharedAndUnique(plugins) {
  const byName = new Map(plugins.map((p) => [p.name, p]))
  const source = byName.get(SHARED_SOURCE)
  const copy = byName.get(SHARED_COPY)
  const sharedSkills = new Set(
    SHARED.filter((rel) => rel.startsWith('skills/')).map((rel) => rel.slice('skills/'.length)),
  )

  const owners = new Map()
  for (const plugin of plugins) {
    for (const skill of plugin.skillNames) {
      if (!owners.has(skill)) owners.set(skill, [])
      owners.get(skill).push(plugin.name)
    }
  }
  for (const [skill, names] of owners) {
    if (names.length > 1 && !sharedSkills.has(skill)) {
      fail(`skill '${skill}' is in more than one plugin (${names.join(', ')}). A skill belongs to one plugin unless it is listed in SHARED.`)
    }
  }

  if (!source || !copy) {
    fail(`plugin/${SHARED_SOURCE} and plugin/${SHARED_COPY} must both exist for the SHARED copy check.`)
    return
  }
  for (const rel of SHARED) {
    const from = join(source.root, rel)
    const to = join(copy.root, rel)
    if (!existsSync(from)) {
      fail(`plugin/${SHARED_SOURCE}/${rel}: listed in SHARED but missing.`)
      continue
    }
    if (!existsSync(to)) {
      fail(`plugin/${SHARED_COPY}/${rel}: missing. Run \`pnpm sync:skills\`.`)
      continue
    }
    const fromFiles = statSync(from).isDirectory() ? listFilesRecursive(from) : ['']
    const toFiles = statSync(to).isDirectory() ? listFilesRecursive(to) : ['']
    const drift =
      fromFiles.join('\n') !== toFiles.join('\n') ||
      fromFiles.some((f) => !readFileSync(join(from, f)).equals(readFileSync(join(to, f))))
    if (drift) {
      fail(
        `plugin/${SHARED_COPY}/${rel} differs from plugin/${SHARED_SOURCE}/${rel}. Edit the ${SHARED_SOURCE} copy, then run \`pnpm sync:skills\`.`,
      )
    }
  }
}

/**
 * Every backticked `dtpr-…` name in a SKILL.md that is not a plugin or a
 * reference prompt must be a skill that exists. A `dtpr` skill that is not
 * shared must not route to a skill only `dtpr-studio` has.
 */
function verifySkillMentions(plugins) {
  const allSkills = new Set(plugins.flatMap((p) => [...p.skillNames]))
  const pluginNames = new Set(plugins.map((p) => p.name))
  const sharedSkills = new Set(
    SHARED.filter((rel) => rel.startsWith('skills/')).map((rel) => rel.slice('skills/'.length)),
  )
  const deployer = plugins.find((p) => p.name === SHARED_COPY)
  for (const plugin of plugins) {
    for (const { path, body, frontmatter } of plugin.skills) {
      const text = `${frontmatter.description ?? ''}\n${body}`
      for (const m of text.matchAll(/`(dtpr-[a-z0-9-]+)`/g)) {
        const tok = m[1]
        if (pluginNames.has(tok) || tok.startsWith('dtpr-references-')) continue
        if (!allSkills.has(tok)) {
          fail(`${path}: names \`${tok}\`, which is not a skill in any plugin.`)
          continue
        }
        if (
          plugin === deployer &&
          !sharedSkills.has(frontmatter.name) &&
          !deployer.skillNames.has(tok)
        ) {
          fail(
            `${path}: routes to \`${tok}\`, which only dtpr-studio has. A deployer cannot run it; name the gap for the DTPR maintainers instead.`,
          )
        }
      }
    }
  }
}

function discoverPlugins() {
  return readdirSync(PLUGINS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(PLUGINS_DIR, d.name, '.claude-plugin', 'plugin.json')))
    .map((d) => ({ name: d.name, root: join(PLUGINS_DIR, d.name) }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

function main() {
  const plugins = discoverPlugins()
  if (plugins.length === 0) fail(`${PLUGINS_DIR}: no plugins found.`)

  const toolNames = loadMcpToolNames()
  const allEvalSets = []
  const summary = []

  for (const plugin of plugins) {
    const skillsDir = join(plugin.root, 'skills')
    let skillDirents = []
    try {
      skillDirents = readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory())
    } catch {
      /* reported below */
    }
    if (skillDirents.length === 0) fail(`${skillsDir}: no skill directories found.`)
    plugin.skillNames = new Set(skillDirents.map((d) => d.name))
    plugin.skills = skillDirents.map((d) => verifySkill(join(skillsDir, d.name))).filter(Boolean)

    const evalsDir = join(plugin.root, 'evals')
    let evalFiles = []
    try {
      evalFiles = readdirSync(evalsDir).filter((f) => f.endsWith('.evals.json'))
    } catch {
      /* reported below */
    }
    if (evalFiles.length === 0) fail(`${evalsDir}: no *.evals.json files found.`)
    for (const f of evalFiles) {
      const set = verifyEvalSet(plugin, f)
      if (set) allEvalSets.push(set)
    }

    // Reads .mcp.json, so it runs before the tool-reference check needs
    // to know whether the plugin registers Clarable's server.
    const currentVersion = verifyPluginVersionCoherence(plugin)
    verifyPluginVersionBumped(plugin, currentVersion)
    verifyToolReferences(plugin, plugin.skills, toolNames)

    const researchDir = join(plugin.root, 'research')
    let corpusCount = 0
    if (existsSync(researchDir)) {
      const corpusEntries = listCorpusEntries(researchDir)
      corpusCount = corpusEntries.length
      for (const entry of corpusEntries) verifyCorpusEntry(entry.path, entry.name)
      verifyIndex(plugin, join(researchDir, 'INDEX.md'), new Set(corpusEntries.map((e) => e.name)))
    }

    summary.push(
      `${plugin.name} ${currentVersion ?? '?'} (${plugin.skills.length} skills, ${evalFiles.length} eval sets${existsSync(researchDir) ? `, ${corpusCount} corpus entries` : ''})`,
    )
  }

  const allSkillNames = new Set(plugins.flatMap((p) => [...(p.skillNames ?? [])]))
  verifyEvalSymmetry(allEvalSets, allSkillNames)
  verifySharedAndUnique(plugins)
  verifySkillBundles(plugins)
  verifySkillMentions(plugins)
  verifyPromptsBundle(plugins)

  for (const w of warnings) console.warn(`plugin conformance warning: ${w}`)

  if (failures.length > 0) {
    console.error('plugin conformance check FAILED:')
    for (const f of failures) console.error(`  - ${f}`)
    process.exit(1)
  }
  // Count the bundled prompts for the summary line. Best-effort —
  // verifyPromptsBundle has already failed loudly if the bundle is
  // missing or stale, so we just want a simple count here.
  let promptsBundledCount = 0
  try {
    const raw = readFileSync(PROMPTS_BUNDLE_PATH, 'utf8')
    promptsBundledCount = [...raw.matchAll(/name:\s*"([a-z][a-z0-9_-]*)"/g)].length
  } catch {
    /* noop */
  }
  console.log(
    `plugin conformance check passed: ${summary.join('; ')}; ${toolNames.size} MCP tools, ${promptsBundledCount} bundled prompts.`,
  )
}

main()
