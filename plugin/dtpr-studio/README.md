# DTPR studio plugin

For maintainers working on DTPR itself. Critique and design the taxonomy at the meta-structure, category, element, and symbol tiers; translate schema copy into the manifest's locales; grade content for public comprehension; triage the element suggestions deployers send in; and keep the research corpus behind it all. The plugin bundles **seven skills** and auto-registers DTPR's remote MCP at `https://api.dtpr.io/mcp`.

People deploying DTPR (describing a system as a datachain and publishing it) want the other plugin, [`dtpr`](../dtpr/README.md).

## Install

`dtpr-studio` assumes a clone of `Helpful-Places/dtpr` with `pnpm` installed: its skills hand off to `pnpm --filter ./api schema:*` commands and read and write the research corpus in `plugin/dtpr-studio/research/`. From the root of the clone, in Claude Code:

```
/plugin marketplace add ./
/plugin install dtpr-studio
```

Install `dtpr` from the same marketplace as well if you want to draft and publish datachains in the same session. Organizations on Claude Team or Enterprise can sync both plugins from the private mirror, [`Helpful-Places/dtpr-plugin`](https://github.com/Helpful-Places/dtpr-plugin); the skills still expect a clone of `Helpful-Places/dtpr` to work in.

## Skills

The seven skills are peers — no runtime router. Pick by the tier the question lives at.

| Skill | Tier | Use when |
| --- | --- | --- |
| `dtpr-datachain-structure` | Meta-structure | Critiquing or proposing changes to the datachain-type shape itself (categories, requirements, retirement, the locale allow-list). |
| `dtpr-category-audit` | Category | Auditing one category's element collection for coherence, overlap, and gaps. |
| `dtpr-element-design` | Element | Drafting, editing, or retiring one element — its title, description, variables, and symbol disposition (reuse / hand-off / iterate). |
| `dtpr-symbol-design` | Symbol | Proposing or refining an SVG symbol for an element — three variants per round, local HTML preview, finalized markup. |
| `dtpr-translate` | Locale | Filling in non-English locale rows on an element, category, or pasted English fragment, against the active manifest's locale allow-list. |
| `dtpr-triage-suggestions` | Intake | Working through the element suggestions deployers send with `dtpr-suggest-element`: what is open, what is covered, what duplicates what, and the replies. |
| `dtpr-comprehension-audit` | Comprehension | Grading any DTPR content (an element, a category, a datachain-instance, or pasted markdown) against the public-comprehension rubric. |

Elements are added incrementally. `dtpr-element-design` lands an added or copy-edited element in place in the current beta, on the maintainer's yes: the element file, a proposal record under `proposals/elements/accepted/`, and translations through `schema:translate`. It never commits. Changes a published version cannot absorb (a retirement, a rename, a change of meaning, or any change once the newest version is stable) and the meta-structure and category-tier proposals still hand off a `pnpm --filter ./api schema:new <type> <YYYY-MM-DD>-beta` command line, which the skill does not invoke. `dtpr-element-design` hands off the SVG step to `dtpr-symbol-design`, which writes a local HTML preview but never into `api/schemas/<type>/<version>/symbols/` — the user saves the chosen variant themselves.

## Shared with `dtpr`

`dtpr-comprehension-audit` and `references/` ship in both plugins. This directory is their source. After editing them, run `pnpm sync:skills` to copy them into `plugin/dtpr/`; `pnpm test:plugin` fails if the copies drift. The shared skill is written to work in either plugin: it names siblings with the plugin they live in, and runs its corpus lookup only where the corpus is reachable.

## References

Read-only content the skills depend on, cited from skill bodies as `references/<slug>.md`. This folder is the source; `pnpm sync:skills` copies each file into the `references/` folder of every skill that cites it, in both plugins, so the path resolves from the skill's own folder and a skill installed on its own still has it:

- `references/comprehension-rubric.md` — the qualitative rubric `dtpr-comprehension-audit` applies and the three schema-tier skills inline. Seven checklist items (audience fit, plain-language, symbol legibility, ambiguity flags, locale coverage, variable-substitution clarity, overlap and distinctness) plus a holistic overall verdict.
- `references/comprehension-block-template.md` — the exact output shape of the inlined **Comprehension check** block, with a `Rubric version:` trailer. Copy verbatim; keep the bullets in order.

## Research corpus

`research/` is a file-based, author-seeded knowledge base that compounds across sessions. The first time a skill needs a framework (ISO 42001, NIST AI RMF), a regulatory text (EU AI Act), or a prior-art pattern (algorithmic-transparency notices), it dispatches a researcher via the `Task` tool (when available), captures the synthesis as a corpus entry, and every later session cites it instead of re-researching. Entries land in the repository through a normal PR.

The corpus is for work on DTPR itself. Deployers never need it: what the research contributes reaches them through the schema, as each element's and category's own citation.

- `research/README.md` — corpus contract: slug convention, frontmatter schema, `authority_tier` enum, `applicability_tags` vocabulary, freshness + supersession, consumer-side degradation.
- `research/INDEX.md` — append-only flat table of every entry. `plugin/verify.mjs` confirms new rows were appended at EOF.
- **Privacy:** filenames prefixed with `_` are git-ignored (see `research/.gitignore`). Use that for citations you do not want in the public repository — un-scrubbed regulatory drafts, internal memos, confidential vendor responses.

## Hosts

Claude Code is the host this plugin is built for: the full loop needs `Read`, `WebFetch`, `Task` (research sub-agents), and `Write` (corpus entries and local previews). On hosts without `Task` or `Write`, research misses degrade to a logged gap in the output.

## Changelog

See [CHANGELOG.md](CHANGELOG.md). The skills' history before the 1.1.0 split is in `plugin/dtpr/CHANGELOG.md`.

## Licence

Apache-2.0. See [LICENSE](LICENSE).
