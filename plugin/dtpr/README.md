# DTPR plugin

For people deploying DTPR. Draft a DTPR datachain that describes an AI system, check that it reads clearly to the public, publish it on Clarable, and suggest the elements DTPR is missing, without leaving your Claude host. The plugin bundles **four skills** and auto-registers two remote MCP servers: DTPR's at `https://api.dtpr.io/mcp`, and Clarable's at `https://api.clarable.com/mcp`, which only `dtpr-publish` uses.

Maintaining DTPR itself (its categories, elements, symbols, translations, and the research behind them) is a different job, with its own plugin: [`dtpr-studio`](../dtpr-studio/README.md).

## Install

The plugin lives inside the `Helpful-Places/dtpr` repository. Installation paths differ per host:

**Claude Code**

```
/plugin marketplace add Helpful-Places/dtpr
/plugin install dtpr
```

**Claude Team/Enterprise organizations** — claude.ai only syncs a plugin marketplace from a
private or internal repository, so organizations use the private mirror
[`Helpful-Places/dtpr-plugin`](https://github.com/Helpful-Places/dtpr-plugin), which holds both
`dtpr` and `dtpr-studio`. An Owner adds it in Organization settings, and adds both connectors,
`https://api.dtpr.io/mcp` and `https://api.clarable.com/mcp`, under Organization settings ›
Connectors: syncing a plugin does not add the connectors it bundles. Each member then clicks
**Connect** on both (Clarable asks them to sign in). People with read access to the mirror can also
add it in Claude Code. It is a one-way mirror; open PRs against `Helpful-Places/dtpr`, not the
mirror. Its marketplace is named `dtpr` too, so add one or the other, not both.

```
/plugin marketplace add Helpful-Places/dtpr-plugin
/plugin install dtpr
```

Verify the MCP is live:

```
/mcp
```

You should see `dtpr` as a registered server. `/plugin list` should show `dtpr` as installed.

`clarable` is listed too, as needing authentication. It is Clarable's server, used only to publish, and it needs a Clarable sign-in: choose it in `/mcp` and sign in (or create an account) in the browser window that opens. Claude Code mentions it once at startup. Nothing about the other three skills depends on it, and you can leave it signed out, or switch it off in `/mcp`.

**Claude Cowork**

Upload the `plugin/dtpr/` directory via the Cowork plugin upload path. The bundled `.mcp.json` registers the remote MCP on install. Tool availability is probed at session start by `dtpr-draft-datachain` — see the capability matrix below.

**Claude.ai**

Upload the skill files individually through the Claude.ai skill-upload flow (the [install page](https://dtpr.io/docs/developers/agent-skills/install) has ready-made `.skill` downloads). The MCP tools run over HTTP and work independently of the skill-upload path.

## Hosts — capability matrix

`dtpr-draft-datachain` probes the host tools it needs at session start (Phase 0) and degrades gracefully when one is missing.

| Capability | Claude Code | Claude Cowork | Claude.ai |
| --- | --- | --- | --- |
| MCP client | ✅ | ✅ | ✅ |
| `Read` (PDF, local files) | ✅ | Probe at session start | Unavailable — paste or attach excerpts |
| `WebFetch` (URLs) | ✅ | Probe at session start | Probe at session start |

## Skills

| Skill | Use when |
| --- | --- |
| `dtpr-draft-datachain` | Drafting a validated DTPR datachain for a specific AI system, from a PDF, a URL, or a verbal description, in one or more of the locales the schema declares. |
| `dtpr-comprehension-audit` | Grading a datachain, an element, or any pasted content against the public-comprehension rubric. |
| `dtpr-suggest-element` | Suggesting an element DTPR is missing to its maintainers: a pull request on `Helpful-Places/dtpr` that adds one proposal file under `proposals/elements/`, opened through `gh`, or through a prefilled GitHub link without it. Shows the exact file and PR first, and removes anything private by default. |
| `dtpr-publish` | Publishing a finished datachain on Clarable: as a Disclosure, a public page with its own link (CC BY 4.0, deletable, never edited), or as a Technology in the Customer's Clarable Inventory. Needs a Clarable sign-in. |

When a system needs something the taxonomy doesn't have, the skills name the gap instead of drafting schema changes, and `dtpr-suggest-element` sends a missing element to the DTPR maintainers. The format of a suggestion, and what happens to it, are in [`proposals/README.md`](https://github.com/Helpful-Places/dtpr/blob/main/proposals/README.md).

`dtpr-comprehension-audit` and `references/` are copies: their source is `plugin/dtpr-studio/`. Edit them there and run `pnpm sync:skills`, which also copies the reference files into `skills/dtpr-comprehension-audit/references/`; `pnpm test:plugin` fails if any copy drifts, or if a skill here reaches 20,000 characters (Microsoft 365 Copilot's limit).

## Languages

A datachain holds two kinds of text. **Element copy** (the titles and descriptions of the elements it references) comes from the schema in every locale the schema has filled in. **Instance text** (the system's title and description, variable values, action labels) is the deployer's; `dtpr-draft-datachain` translates it into the locales you ask for, within the schema's `manifest.locales`, and lists every machine-translated row for a fluent speaker to review before anything is published.

## Publishing

`dtpr-publish` is the one skill that reaches outside DTPR. The datachain JSON is the portable artifact: it validates against the open schema and can be published anywhere. [Clarable](https://clarable.com), the platform Helpful Places runs, is one place to publish it.

Everyone who signs in to Clarable belongs to a Customer: an organization that uses Clarable, or a person on their own, who is a Customer of one.

- **A Disclosure** is open to every Customer. A datachain becomes an unlisted public page at `commons.clarable.com/d/<key>`, licensed CC BY 4.0, that belongs to the Customer. It can be deleted but not edited, and the skill says so, and what the licence means, before every publish.
- **The Customer's Inventory** takes the datachain as a draft Technology. Publishing it on the Customer's website, when it has one on Clarable, is a separate, separately confirmed step.

Clarable validates and resolves every datachain against `api.dtpr.io` itself; it does not trust the skill's validation. The names of Clarable's tools are a contract between this repository and `Helpful-Places/hp-app`: `CLARABLE_TOOLS` in `plugin/verify.mjs` and a fixture there (`apps/api/spec/fixtures/mcp/clarable_tools.json`) hold the same list, kept identical by hand. Renaming a tool means changing both.

## Troubleshoot

| Symptom | Check |
| --- | --- |
| `/mcp` does not list `dtpr` | Rerun `/plugin install dtpr`; then `/plugin list` to confirm installation. |
| MCP tools time out or return 5xx | Hit `https://api.dtpr.io/healthz` — it should return `{"ok":true,…}`. If not, the upstream API is down. |
| Skills don't trigger on expected prompts | `/plugin list` should show `dtpr`. If it does, try an explicit phrasing like "use `dtpr-draft-datachain` for …". |
| Validation errors reference an unknown element id | Ask the skill to re-list elements (`list_elements`) before constructing the datachain. Skills are instructed to only use returned IDs, but an agent can drift under pressure. |
| A skill named `dtpr-describe-system` still appears | It is the pre-1.1.0 name, from a copy uploaded by hand. Replace it with `dtpr-draft-datachain`. |

## What the plugin is not

- A code SDK for DTPR — the MCP is HTTP and speaks JSON; bring any MCP client.
- A way to change the taxonomy — that is `dtpr-studio`, used by DTPR's maintainers.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release notes. 1.1.0 splits the maintainer skills into `dtpr-studio`, renames `dtpr-describe-system` to `dtpr-draft-datachain`, and adds `dtpr-suggest-element`.

## Licence

Apache-2.0. See [LICENSE](LICENSE).

## Related links

- DTPR standard: <https://dtpr.io>
- API + MCP: <https://api.dtpr.io> (health: <https://api.dtpr.io/healthz>)
- MCP tool reference: <https://dtpr.io/docs/developers/mcp-server/tools/overview>
- Source: <https://github.com/Helpful-Places/dtpr>
