import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundleSkills } from '../lib/skill-bundler.ts'

const API_ROOT = fileURLToPath(new URL('../..', import.meta.url))
const REPO_ROOT = resolve(API_ROOT, '..')

export interface BundleSkillsCmdOptions {
  /** Defaults to plugin/dtpr and plugin/dtpr-studio. */
  pluginRoots?: string[]
  outputPath?: string
  log?: (line: string) => void
}

export interface BundleSkillsCmdResult {
  ok: boolean
  promptCount: number
  outputPath: string
  outputBytes: number
}

/** CLI wrapper around `bundleSkills` — emits the generated TS module
 * the MCP `prompts/list` + `prompts/get` handlers consume. */
export async function bundleSkillsCmd(
  options: BundleSkillsCmdOptions = {},
): Promise<BundleSkillsCmdResult> {
  const log = options.log ?? ((line: string) => console.log(line))
  const pluginRoots = (
    options.pluginRoots ?? [join(REPO_ROOT, 'plugin', 'dtpr'), join(REPO_ROOT, 'plugin', 'dtpr-studio')]
  ).map((r) => resolve(r))
  const outputPath = resolve(
    options.outputPath ?? join(API_ROOT, 'src', 'mcp', 'prompts', 'skills.generated.ts'),
  )
  log(`Bundling skills from ${pluginRoots.join(', ')}`)
  const result = await bundleSkills({ pluginRoots, outputPath })
  log(`  wrote ${result.prompts.length} prompts to ${outputPath} (${result.outputBytes} bytes)`)
  for (const p of result.prompts) {
    log(`  - ${p.name}`)
  }
  return {
    ok: true,
    promptCount: result.prompts.length,
    outputPath: result.outputPath,
    outputBytes: result.outputBytes,
  }
}
