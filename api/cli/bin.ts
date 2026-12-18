#!/usr/bin/env -S tsx
import { build, validateCmd } from './commands/build.ts'
import { bundleSkillsCmd } from './commands/bundle-skills.ts'
import { schemaNew } from './commands/new.ts'
import { schemaPromote } from './commands/promote.ts'
import { translateApply, translateExtract, translateStatus } from './commands/translate.ts'

/**
 * DTPR API CLI entry point. Single binary (`pnpm api <command>`) with
 * subcommands for the schema authoring workflow.
 */

interface CommonFlags {
  sourceRoot?: string
  outputRoot?: string
}

function parseCommonFlags(args: string[]): { positional: string[]; flags: CommonFlags } {
  const positional: string[] = []
  const flags: CommonFlags = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--source-root' && args[i + 1]) {
      flags.sourceRoot = args[++i]
    } else if (arg === '--output-root' && args[i + 1]) {
      flags.outputRoot = args[++i]
    } else {
      positional.push(arg)
    }
  }
  return { positional, flags }
}

type Command = (args: string[]) => Promise<number>

const commands: Record<string, Command> = {
  build: async (args) => {
    const { positional, flags } = parseCommonFlags(args)
    const version = positional[0]
    if (!version) {
      console.error('usage: api build <version> [--source-root DIR] [--output-root DIR]')
      return 2
    }
    const result = await build(version, flags)
    return result.ok ? 0 : 1
  },
  validate: async (args) => {
    const { positional, flags } = parseCommonFlags(args)
    const version = positional[0]
    if (!version) {
      console.error('usage: api validate <version> [--source-root DIR]')
      return 2
    }
    const result = await validateCmd(version, flags)
    return result.ok ? 0 : 1
  },
  new: async (args) => {
    const { positional, flags } = parseCommonFlags(args)
    const [type, newVersion] = positional
    if (!type || !newVersion) {
      console.error(
        'usage: api new <type> <YYYY-MM-DD-beta> [--source-root DIR]',
      )
      return 2
    }
    const result = await schemaNew(type, newVersion, flags)
    return result.ok ? 0 : 2
  },
  promote: async (args) => {
    const { positional, flags } = parseCommonFlags(args)
    const version = positional[0]
    if (!version) {
      console.error('usage: api promote <type>@<YYYY-MM-DD>-beta [--source-root DIR]')
      return 2
    }
    const result = await schemaPromote(version, flags)
    return result.ok ? 0 : 2
  },
  translate: async (args) => {
    const usage =
      'usage: api translate extract <version> --locales a,b [--all] [--out-dir DIR] [--source-root DIR]\n' +
      '       api translate apply <version> <catalog.json>... [--source-root DIR]\n' +
      '       api translate status <version> [--source-root DIR]'
    const [action, ...rest] = args
    const positional: string[] = []
    const opts: { sourceRoot?: string; outDir?: string; all?: boolean } = {}
    let locales: string[] = []
    for (let i = 0; i < rest.length; i++) {
      const arg = rest[i]!
      if (arg === '--source-root' && rest[i + 1]) opts.sourceRoot = rest[++i]
      else if (arg === '--out-dir' && rest[i + 1]) opts.outDir = rest[++i]
      else if (arg === '--locales' && rest[i + 1]) locales = rest[++i]!.split(',').filter(Boolean)
      else if (arg === '--all') opts.all = true
      else positional.push(arg)
    }
    const [version, ...catalogs] = positional
    if (!version || (action !== 'extract' && action !== 'apply' && action !== 'status')) {
      console.error(usage)
      return 2
    }
    if (action === 'status') return (await translateStatus(version, opts)).ok ? 0 : 1
    const result =
      action === 'extract'
        ? await translateExtract(version, locales, opts)
        : await translateApply(version, catalogs, opts)
    return result.ok ? 0 : 1
  },
  'bundle-skills': async (args) => {
    const opts: { pluginRoots?: string[]; outputPath?: string } = {}
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!
      // Repeatable: one --plugin-root per plugin to bundle.
      if (arg === '--plugin-root' && args[i + 1]) (opts.pluginRoots ??= []).push(args[++i]!)
      else if (arg === '--output-path' && args[i + 1]) opts.outputPath = args[++i]
    }
    const result = await bundleSkillsCmd(opts)
    return result.ok ? 0 : 1
  },
  '--help': async () => {
    printHelp()
    return 0
  },
  '-h': async () => {
    printHelp()
    return 0
  },
  help: async () => {
    printHelp()
    return 0
  },
}

function printHelp(): void {
  console.log(`DTPR API CLI

Usage: api <command> [args...]

Commands:
  build <version>                Validate and emit JSON bundles for a schema version
  validate <version>             Validate a schema version (no emit)
  new <type> <YYYY-MM-DD-beta>   Draft a new beta by copying the newest existing version
  promote <type>@<date>-beta     Promote a beta version to stable (writes a branch ready for PR)
  translate extract <version>    Export fields missing --locales to JSON catalogs for translation
  translate apply <version>      Write filled catalogs back into the YAML sources
  translate status <version>     Check translations.yaml and print per-locale review status
  bundle-skills                  Regenerate src/mcp/prompts/skills.generated.ts from plugin/dtpr*/

Version strings: '<type>@<YYYY-MM-DD>[-beta]' (e.g. 'ai@2026-04-16-beta')
`)
}

async function main() {
  const [, , command, ...rest] = process.argv
  const runner = command ? commands[command] : undefined
  if (!runner) {
    printHelp()
    process.exit(command ? 2 : 0)
  }
  const exitCode = await runner(rest)
  process.exit(exitCode)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e))
  process.exit(1)
})
