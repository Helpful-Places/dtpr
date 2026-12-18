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
 */
import { cpSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PLUGIN_DIR = dirname(fileURLToPath(import.meta.url))

// Paths relative to a plugin root. Keep in step with SHARED in verify.mjs.
export const SHARED = ['skills/dtpr-comprehension-audit', 'references']

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const rel of SHARED) {
    const from = join(PLUGIN_DIR, 'dtpr-studio', rel)
    const to = join(PLUGIN_DIR, 'dtpr', rel)
    rmSync(to, { recursive: true, force: true })
    cpSync(from, to, { recursive: true })
    console.log(`copied plugin/dtpr-studio/${rel} -> plugin/dtpr/${rel}`)
  }
}
