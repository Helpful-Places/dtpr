#!/usr/bin/env node
/**
 * Copy what the `dtpr` plugin shares with `dtpr-studio` from its source of
 * truth in plugin/dtpr-studio/ into plugin/dtpr/.
 *
 *   pnpm sync:skills
 *
 * Plugins install and mirror as plain directory trees, so a symlink from one
 * plugin into the other would dangle. The copy is checked instead:
 * `pnpm test:plugin` fails when it differs from the source. Edit the files in
 * plugin/dtpr-studio/, then run this.
 *
 * It also bundles plugin/dtpr-studio/references/ into each skill that cites
 * them: a skill citing `references/<file>.md` gets a copy at
 * skills/<skill>/references/<file>.md, in both plugins. A skill installed on
 * its own (npx skills, a .skill zip, Gemini, Copilot) then carries the files
 * it reads, and the path resolves from the skill's own folder.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))

// Paths relative to a plugin root. Keep in step with SHARED in verify.mjs.
export const SHARED = ['skills/dtpr-comprehension-audit', 'references']

// Plugin roots, source first, and where the reference files come from.
export const PLUGINS = ['dtpr-studio', 'dtpr']
export const REFERENCES_SOURCE = join(PLUGIN_DIR, 'dtpr-studio', 'references')

/** The reference files a SKILL.md cites as `references/<file>.md`. */
export function citedReferences(skillMd) {
  return [...new Set([...skillMd.matchAll(/`references\/([a-z0-9-]+\.md)`/g)].map((m) => m[1]))].sort()
}

/** Copy into every skill of a plugin the reference files it cites. */
function bundleReferences(plugin) {
  const skillsDir = join(PLUGIN_DIR, plugin, 'skills')
  for (const skill of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!skill.isDirectory()) continue
    const skillMd = join(skillsDir, skill.name, 'SKILL.md')
    if (!existsSync(skillMd)) continue
    const cited = citedReferences(readFileSync(skillMd, 'utf8'))
    const to = join(skillsDir, skill.name, 'references')
    rmSync(to, { recursive: true, force: true })
    if (cited.length === 0) continue
    mkdirSync(to)
    for (const file of cited) cpSync(join(REFERENCES_SOURCE, file), join(to, file))
    console.log(`bundled ${cited.join(', ')} -> plugin/${plugin}/skills/${skill.name}/references/`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  bundleReferences('dtpr-studio')
  for (const rel of SHARED) {
    const from = join(PLUGIN_DIR, 'dtpr-studio', rel)
    const to = join(PLUGIN_DIR, 'dtpr', rel)
    rmSync(to, { recursive: true, force: true })
    cpSync(from, to, { recursive: true })
    console.log(`copied plugin/dtpr-studio/${rel} -> plugin/dtpr/${rel}`)
  }
  bundleReferences('dtpr')
}
