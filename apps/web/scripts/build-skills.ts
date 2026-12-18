#!/usr/bin/env -S tsx
/**
 * Build-time packager for the DTPR Claude plugins' skills (plugin/dtpr and
 * plugin/dtpr-studio).
 *
 * Why this exists: Claude Code installs the whole plugin from the
 * marketplace in one click, but Claude Desktop and Claude.ai accept
 * skills one zip at a time through their upload UI. This script
 * produces per-skill `.skill` zips and a combined bundle so those
 * hosts get a friendly download path that matches the plugin source.
 *
 * Validates each SKILL.md's frontmatter against Claude Desktop's
 * 1024-character description cap — a hard failure here is preferable
 * to shipping a bundle that bounces at upload time.
 *
 * Outputs land under `apps/web/public/skills/<plugin>/<version>/` and are
 * served from `dtpr.io/skills/<plugin>/<version>/...` once the site
 * deploys. Downloads from before the 1.0.0 split, at /skills/<version>/,
 * redirect to them (server/utils/legacyRedirects.ts).
 *
 * Zips are written by the dependency-free ZIP writer in `lib/zip.ts`,
 * shared with the Figma plugin packager. See that file for why the
 * build doesn't shell out to `zip` or depend on `archiver`.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildZip, type ZipEntry } from './lib/zip.ts'

const DESCRIPTION_LIMIT = 1024

const here = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(here, '../../..')
const PLUGINS = ['dtpr', 'dtpr-studio']
const outRoot = resolve(here, '../public/skills')

// Set per plugin by main(); the helpers below read the plugin being built.
let pluginRoot = ''
let skillsRoot = ''

interface PluginManifest {
  name: string
  version: string
}

interface SkillEntry {
  name: string
  path: string
  size: number
  sha256: string
}

interface BundleEntry {
  path: string
  size: number
  sha256: string
}

interface PluginOutput {
  plugin: string
  version: string
  bundle: BundleEntry
  skills: SkillEntry[]
}

interface OutputManifest {
  generated_at: string
  plugins: PluginOutput[]
}

function readPluginManifest(): PluginManifest {
  const raw = readFileSync(resolve(pluginRoot, '.claude-plugin/plugin.json'), 'utf8')
  const parsed = JSON.parse(raw) as PluginManifest
  if (!parsed.name || !parsed.version) {
    throw new Error('plugin.json is missing name or version')
  }
  return parsed
}

function parseFrontmatter(content: string): Record<string, string> {
  const match = /^---\n([\s\S]*?)\n---/.exec(content)
  if (!match) {
    throw new Error('missing YAML frontmatter')
  }
  const fields: Record<string, string> = {}
  const lines = match[1].split('\n')
  let currentKey: string | null = null
  let buf: string[] = []
  const flush = () => {
    if (currentKey) {
      fields[currentKey] = buf.join(' ').replace(/\s+/g, ' ').trim()
    }
  }
  for (const line of lines) {
    const m = /^([a-z_][a-z0-9_]*):\s*(.*)$/.exec(line)
    if (m) {
      flush()
      currentKey = m[1]
      buf = [m[2]]
    } else if (currentKey) {
      buf.push(line.trim())
    }
  }
  flush()
  return fields
}

function validateSkill(dir: string): { name: string; descriptionLength: number } {
  const skillMdPath = resolve(skillsRoot, dir, 'SKILL.md')
  const content = readFileSync(skillMdPath, 'utf8')
  const fm = parseFrontmatter(content)
  if (!fm.name) throw new Error(`${dir}/SKILL.md: missing 'name' in frontmatter`)
  if (!fm.description) throw new Error(`${dir}/SKILL.md: missing 'description' in frontmatter`)
  if (fm.name !== dir) {
    throw new Error(`${dir}/SKILL.md: 'name' (${fm.name}) does not match directory name (${dir})`)
  }
  if (fm.description.length > DESCRIPTION_LIMIT) {
    throw new Error(
      `${dir}/SKILL.md: description is ${fm.description.length} chars, exceeds Claude Desktop's ${DESCRIPTION_LIMIT}-char cap. Trim the description before shipping — the routing-to-siblings block is the usual fat.`
    )
  }
  return { name: fm.name, descriptionLength: fm.description.length }
}

function listSkills(): string[] {
  return readdirSync(skillsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort()
}

function sha256(filepath: string): string {
  const hash = createHash('sha256')
  hash.update(readFileSync(filepath))
  return hash.digest('hex')
}

function readDirRecursive(root: string, base = ''): ZipEntry[] {
  const entries: ZipEntry[] = []
  for (const d of readdirSync(resolve(skillsRoot, root, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${d.name}` : d.name
    if (d.isDirectory()) {
      entries.push({ name: `${root}/${rel}/`, data: Buffer.alloc(0) })
      entries.push(...readDirRecursive(root, rel))
    } else if (d.isFile()) {
      const full = resolve(skillsRoot, root, rel)
      entries.push({ name: `${root}/${rel}`, data: readFileSync(full) })
    }
  }
  return entries
}

function writeSkillZip(skillName: string, outPath: string): void {
  // Top-level dir entry, then everything inside the skill folder. The
  // dir entry isn't strictly required, but Claude Desktop's upload UI
  // and most unzip tools render the archive more cleanly with it.
  const entries: ZipEntry[] = [
    { name: `${skillName}/`, data: Buffer.alloc(0) },
    ...readDirRecursive(skillName),
  ]
  writeFileSync(outPath, buildZip(entries))
}

function writeBundleZip(versionDir: string, outPath: string, fileNames: string[]): void {
  const entries: ZipEntry[] = fileNames.map((name) => ({
    name,
    data: readFileSync(resolve(versionDir, name)),
  }))
  writeFileSync(outPath, buildZip(entries))
}

// ---------------------------------------------------------------------------

function bundleReadme(plugin: PluginManifest, skills: string[]): string {
  const lines = [
    `DTPR Claude plugin ${plugin.name} — skill bundle v${plugin.version}`,
    '',
    `This zip contains ${skills.length} Agent Skills, each pre-packaged as a \`.skill\``,
    'file (a renamed zip). To install on Claude Desktop or Claude.ai:',
    '',
    '  1. Unzip this archive.',
    "  2. In your host's skill-upload UI, add each `.skill` file one at a time.",
    '  3. Register the DTPR MCP server separately at https://api.dtpr.io/mcp.',
    '',
    'Claude Code users should install via the marketplace instead:',
    '',
    '  /plugin marketplace add Helpful-Places/dtpr',
    `  /plugin install ${plugin.name}`,
    '',
    'That path bundles the MCP registration and avoids per-skill uploads.',
    '',
    'Skills in this bundle:',
    ...skills.map((s) => `  - ${s}.skill`),
    '',
    `Source: https://github.com/Helpful-Places/dtpr/tree/main/plugin/${plugin.name}`,
    'Docs:   https://dtpr.io/docs/developers/agent-skills/install',
    '',
  ]
  return lines.join('\n')
}

function buildPlugin(name: string): PluginOutput {
  pluginRoot = resolve(repoRoot, 'plugin', name)
  skillsRoot = resolve(pluginRoot, 'skills')
  const plugin = readPluginManifest()
  const skills = listSkills()
  console.log(`[build-skills] plugin ${plugin.name} v${plugin.version}, ${skills.length} skills`)

  // Validate everything before writing anything — fail fast.
  const validated = skills.map((dir) => ({ dir, ...validateSkill(dir) }))
  for (const v of validated) {
    console.log(`  ✓ ${v.name} (description: ${v.descriptionLength}/${DESCRIPTION_LIMIT} chars)`)
  }

  const relDir = `${plugin.name}/${plugin.version}`
  const versionDir = resolve(outRoot, relDir)
  rmSync(resolve(outRoot, plugin.name), { recursive: true, force: true })
  mkdirSync(versionDir, { recursive: true })

  // Per-skill .skill zips.
  const skillEntries: SkillEntry[] = []
  for (const v of validated) {
    const outPath = resolve(versionDir, `${v.name}.skill`)
    writeSkillZip(v.name, outPath)
    const size = statSync(outPath).size
    skillEntries.push({
      name: v.name,
      path: `${relDir}/${v.name}.skill`,
      size,
      sha256: sha256(outPath),
    })
    console.log(`  → ${relative(outRoot, outPath)} (${size} bytes)`)
  }

  // Combined bundle: INSTALL.txt + the per-skill .skill files.
  const bundleName = `${plugin.name}-skills.zip`
  writeFileSync(resolve(versionDir, 'INSTALL.txt'), bundleReadme(plugin, validated.map((v) => v.name)))
  const bundlePath = resolve(versionDir, bundleName)
  writeBundleZip(versionDir, bundlePath, ['INSTALL.txt', ...validated.map((v) => `${v.name}.skill`)])
  const bundleSize = statSync(bundlePath).size
  console.log(`  → ${relative(outRoot, bundlePath)} (${bundleSize} bytes)`)

  // Sanity check: install doc should reference the current version so
  // the download links don't 404 after a bump. Warn-only so a CI
  // build that hasn't synced the doc yet doesn't block.
  const installDoc = resolve(here, '../content/docs/developers/5.agent-skills/1.install.md')
  try {
    const docContent = readFileSync(installDoc, 'utf8')
    if (!docContent.includes(`/skills/${relDir}/`)) {
      console.warn(
        `[build-skills] WARNING: ${relative(repoRoot, installDoc)} does not reference /skills/${relDir}/. ` +
          `Update the bundled-zip section to point at the new version.`
      )
    }
  } catch {
    // Doc not present in this checkout — skip silently.
  }

  return {
    plugin: plugin.name,
    version: plugin.version,
    bundle: { path: `${relDir}/${bundleName}`, size: bundleSize, sha256: sha256(bundlePath) },
    skills: skillEntries,
  }
}

function main() {
  // Pre-split builds wrote /skills/<version>/ directly; clear any left over.
  mkdirSync(outRoot, { recursive: true })
  for (const d of readdirSync(outRoot, { withFileTypes: true })) {
    if (d.isDirectory() && /^\d+\.\d+\.\d+/.test(d.name)) rmSync(resolve(outRoot, d.name), { recursive: true, force: true })
  }

  const plugins = PLUGINS.map(buildPlugin)

  // Top-level manifest the install page (and any verifier) consumes.
  const manifest: OutputManifest = { generated_at: new Date().toISOString(), plugins }
  const manifestPath = resolve(outRoot, 'manifest.json')
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`  → ${relative(outRoot, manifestPath)}`)

  console.log('[build-skills] done')
}

try {
  main()
} catch (err) {
  console.error('[build-skills] FAILED')
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
}
