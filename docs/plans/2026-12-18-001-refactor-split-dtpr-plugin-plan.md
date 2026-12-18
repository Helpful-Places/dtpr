---
title: Split the DTPR plugin into a deployer plugin and a maintainer plugin - Plan
type: refactor
date: 2026-12-18
topic: split-dtpr-plugin
execution: code
artifact_readiness: decisions D1–D5 resolved 2026-12-18; ready for PR A
---

# Split the DTPR plugin - Plan

## Goal

`plugin/dtpr` (0.5.0, eight skills) serves two audiences who want different things:

- **Deployers** are organizations putting AI systems in front of the public. They describe a system as a datachain, check it reads well, and publish it on Clarable. They never edit the taxonomy.
- **Maintainers** are the people who evolve DTPR itself: categories, elements, symbols, locales, and the research behind them. They work in a clone of this repo and open schema PRs.

Today a deployer who installs `dtpr` gets five taxonomy-authoring skills they will never use. Those skills compete with `dtpr-draft-datachain` in description routing, and their `schema:new` handoffs assume a repo clone the deployer doesn't have. This plan splits the plugin in two. It also gives deployers one way back into the taxonomy: a new skill that turns a gap found while describing a system into a pull request suggesting an element.

## Proposed shape

| | **`dtpr`** (deployer, keeps the existing name) | **`dtpr-studio`** (maintainer, new) |
| --- | --- | --- |
| Skills | `dtpr-draft-datachain`, `dtpr-publish`, `dtpr-comprehension-audit` (D2), **new `dtpr-suggest-element`** | `dtpr-datachain-structure`, `dtpr-category-audit`, `dtpr-element-design`, `dtpr-symbol-design`, `dtpr-translate`, `dtpr-comprehension-audit` (D2), **new `dtpr-triage-suggestion`** (optional, see Phase 4) |
| MCP servers | `dtpr`, `clarable` | `dtpr` only |
| `references/` | rubric + block template, synced copy (D2) | rubric + block template, source of truth |
| `research/` | none (D3) | owns the corpus and writes to it |
| Assumes | an MCP client, plus optionally `gh` to suggest an element | a clone of `Helpful-Places/dtpr` with `pnpm` |

The deployer plugin keeps the name `dtpr`, so the existing install commands (`/plugin install dtpr`, `npx skills add Helpful-Places/dtpr`) keep reaching the audience they reach today. Maintainers, who are few and internal, re-install under the new name.

Both plugins carry the Apache-2.0 `LICENSE` and `"license": "Apache-2.0"` in `plugin.json`. That was added to `plugin/dtpr` on 2026-12-18 because the private mirror only holds `plugin/dtpr` and so had no license file.

## Decisions (resolved 2026-12-18)

- **D1 — Names.** The deployer plugin stays `dtpr`; the maintainer plugin is `dtpr-studio`. Renaming the deployer plugin would have broken every existing install.
- **D2 — `dtpr-comprehension-audit` ships in both plugins.** Deployers grade a datachain-instance; maintainers grade elements and categories, and the three schema-tier skills inline its rubric. The source of truth lives in `dtpr-studio`. `pnpm sync:skills` copies the skill and `references/` into `dtpr`, and `verify.mjs` fails if the copy has drifted. Symlinks across plugin directories are not an option: marketplace installs and the subtree mirror copy the tree, so a link out of the plugin dir would dangle.
- **D3 — The research corpus lives only in `dtpr-studio`, for work on DTPR itself.** The API does not serve it, and the deployer plugin has no research step. A datachain doesn't need the corpus: in today's skill the step is optional, skipped for familiar system shapes, and produces only a citation in the narrative, never anything in the JSON or its validation. What the research contributes already reaches deployers through the schema, because elements and categories carry their own `citation` provenance (`api/src/schema/element.ts`, `category.ts`, `provenance.ts`). When a corpus entry would help a deployer decide between two elements (for example the EU AI Act Annex III purpose mapping), that guidance goes into the element descriptions or category prompts, where every host sees it.
- **D4 — Suggestions land as proposal files under `proposals/elements/`**, not as edits to `api/schemas/`. See Phase 3. This also becomes the **standard path for maintainers adding elements**: write or accept a proposal, then apply it as an incremental edit to the current beta. Running `schema:new` to regenerate the whole taxonomy is no longer the default way to add an element (Phase 4).
- **D5 — `dtpr-translate` moves to `dtpr-studio`.** It writes locale rows on schema content (element, category and datachain-type copy), which is maintainer work. **A multilingual datachain is still possible in `dtpr`**, done by the agent itself without a skill: see Phase 2.
- **D6 — Suggestion PRs keep their GitHub Discussion.** `.github/workflows/AdminCreateDiscussion.yaml` opens a Discussion for every PR to main, and element suggestions should have one. The workflow copies the PR title and body into the Discussion, so `dtpr-suggest-element` writes the PR body for a public reader, not only for a code reviewer: Phase 3.
- **D7 — `dtpr-describe-system` is renamed `dtpr-draft-datachain`.** The name now says what the skill produces, in DTPR's own word for it. The description keeps the deployer's phrasing ("describe this AI system", "disclose this model") as triggers, because routing works from the description, not the name. The rename goes in PR A, since `dtpr` 1.0.0 is a breaking release anyway. What it touches:
  - the skill directory and `name:`, `evals/describe-system.evals.json`, and every cross-reference in the other skills, evals, both READMEs and the CHANGELOGs;
  - the MCP prompt name served by `api.dtpr.io` (`api/src/mcp/prompts/skills.generated.ts`, `api/test/api/prompts.test.ts`, `api/test/cli/cli-bundle-skills.test.ts`). The server keeps `dtpr-describe-system` as an alias for one release, because MCP clients may call prompts by name;
  - the docs page `apps/web/content/docs/developers/5.agent-skills/2.skills/1.describe-system.md`, with a redirect from the old URL. The legacy `dtpr.ai/en/plugin/skills/describe-system` redirect (`apps/web/test/legacyRedirects.test.ts:77`) points straight at the new URL, not through a second hop;
  - the `.skill` download names in `1.install.md`, and `4.mcp-server/5.prompts.md`;
  - copies uploaded by hand outside the repo, like the `dtpr-describe-system` skill in the Claude.ai organization. They don't update themselves: replace them after release and say so in the migration note.

## Phases

### Phase 1 — Repo layout, manifests, CI (no behaviour change)

1. `plugin/dtpr` stays where it is, keeping its name, history, and mirror; the maintainer skills, `research/` and `references/` are `git mv`ed into a new `plugin/dtpr-studio`.
2. Each plugin gets its own `.claude-plugin/plugin.json`, `.mcp.json`, `README.md`, `CHANGELOG.md`, `LICENSE`, and `evals/*.evals.json`. Versions: `dtpr` → **1.0.0** (a breaking change, because five skills leave it) and `dtpr-studio` → **1.0.0**. Each `.mcp.json` `User-Agent` becomes `dtpr-claude-plugin/<v>` and `dtpr-studio-claude-plugin/<v>`, so `api.dtpr.io` logs can tell them apart.
3. Root `.claude-plugin/marketplace.json` lists both plugins. `plugin/dtpr/.claude-plugin/marketplace.json` (used by the private mirror) stays single-plugin. `dtpr-studio` gets no mirror: maintainers install it from a clone (`/plugin marketplace add ./`).
4. Generalize `evals/verify.mjs` into `plugin/verify.mjs`, which iterates over `plugin/*/` and runs the existing per-plugin checks. New cross-plugin checks:
   - No skill name appears in both plugins, except the D2 shared copy, which must be byte-identical.
   - Every cross-skill mention ("hand off to `dtpr-element-design`") names either a skill in the same plugin or a skill in the other plugin flagged as cross-plugin. Today every skill names all seven others.
   - `CLARABLE_TOOLS` is checked only against the plugin that registers `clarable`.
   - `BUMP_TRIGGERING_PATHS` becomes per plugin.
5. `package.json`: `test:plugin` → `node plugin/verify.mjs`. `plugin-test.yaml` path filters already cover `plugin/**`.
6. The root `skills` symlink (the `npx skills` fast path, #297) keeps pointing at `plugin/dtpr/skills`, so it serves the deployer skills only. Maintainers install `dtpr-studio` from a clone.
7. `plugin/sync-mirror.sh`: `PREFIX` stays `plugin/dtpr`. Its "mirror content must be an earlier state of plugin/dtpr" check walks history and will find the mirror's tree at the pre-split commits, so it passes. Verify that with `--dry-run` before merging.

### Phase 2 — Rewrite cross-references

- **Deployer skills.** Hand-offs to schema-tier skills become hand-offs to `dtpr-suggest-element`, since a deployer can't run `schema:new`. In `dtpr-draft-datachain` (today's `dtpr-describe-system/SKILL.md`), line 129 ("hand off to `dtpr-element-design` …") and the "Not this skill" list point at `dtpr-suggest-element`. The opt-in "propose new elements inline" branch (`suggested_elements`) stays, and its output becomes the natural input to `dtpr-suggest-element`.
- **Maintainer skills.** Drop `dtpr-publish` and `dtpr-draft-datachain` from "See also", or mark them as living in the `dtpr` plugin.
- `api/cli/lib/skill-bundler.ts` bundles both plugins' skills and references into MCP prompts, once each (shared copies must be identical), and `api/src/mcp/prompts.ts` answers the former name `dtpr-describe-system` for one release (`PROMPT_ALIASES`). `skills.generated.ts` is regenerated; `api/test/cli/cli-bundle-skills.test.ts` and `api/test/api/prompts.test.ts` follow.
- Skill bodies that cite `plugin/dtpr/references/...` or `plugin/dtpr/research/...` paths get rewritten to the new roots.

**`dtpr-draft-datachain` without research (D3).** Remove the "Research context" section (today's lines 109–117) and everything that only served it:
- the `Task` and `Write` probes in Phase 0 (lines 49–52), so Phase 0 probes only `Read` and `WebFetch`;
- the corpus mentions in the per-host notes (82, 84);
- the `content_hash`-into-corpus instruction (107);
- the two research rows of the capability table (245–246);
- the evals that exercise corpus lookup.

The narrative's "assumptions" paragraph stops reporting corpus hits and misses. The README's capability matrix loses its `Task` and `Write` rows for `dtpr`, because `dtpr-studio` is the only plugin that uses them.

**A multilingual datachain in `dtpr`, without `dtpr-translate` (D5).** A datachain holds two kinds of text, and they're handled differently:

- **Element copy** (titles and descriptions of the elements a datachain references) comes from the schema, in every locale the schema has filled in. The deployer doesn't translate it. If a locale in `manifest.locales` is missing copy for an element the datachain uses, the skill says which elements and locales are missing, and renders the rest. A `kind: translation-request` proposal file, submitted the same way as an element suggestion, is a later extension of Phase 3.
- **Instance text** (the system's `title`, variable values, and any other `[{ locale, value }]` field the deployer writes) belongs to the deployer. When the person asks for more locales, `dtpr-draft-datachain` has the agent write those rows itself, only for locales in `manifest.locales`. `authoring_provenance` has no field for a translated row, and this split changes no schema, so the narrative lists every machine-translated row under **Translations to review**, a translated variable value is also noted in its `variable_rationale`, and `validate_datachain` runs again afterwards. `render_datachain` then renders in any of those locales.

`dtpr-draft-datachain`'s description and lines 28, 194 and 265, which route translation to `dtpr-translate`, are rewritten to describe this instead.

### Phase 3 — New skill: `dtpr-suggest-element` (deployer plugin)

**Job.** A deployer describing their system finds a concept DTPR has no element for. The skill turns that gap into a reviewable suggestion on `Helpful-Places/dtpr`, without the deployer cloning the repo, running `pnpm`, choosing a schema version, translating, or drawing a symbol. Those stay maintainer work.

**Why a proposal file and not an edit to `api/schemas/` (D4).** An element edit needs a beta version directory, rows for every manifest locale, a `symbol_id` that resolves to an SVG, and `schema:validate` passing. A deployer can't reasonably do any of that, and a half-made schema PR fails CI. A small, structured proposal file is easy to write correctly and easy to review, and `dtpr-element-design` in the studio can take it as input.

**Proposal file.** `proposals/elements/<YYYY-MM-DD>-<slug>.md` is YAML frontmatter plus prose:

```yaml
---
kind: element-suggestion
schema_version: ai@2026-08-12-beta      # the version the gap was found against
category_id: functional_modes           # must exist in that version
proposed_id: agentic_mode               # snake_case, must not collide
title_en: Acting (Agentic AI)
description_en: >-
  ...
closest_existing: [analytical_mode]     # elements considered and why they fall short
system_class: municipal permitting assistant   # generic; no vendor/system names by default
submitted_via: dtpr-suggest-element/1.0.0
---
## Why DTPR needs this
## Evidence (paraphrased; quotes only with the submitter's consent)
```

`verify.mjs` (or a small `proposals/verify.mjs`) checks the frontmatter keys, the `category_id` against that schema version, and that `proposed_id` collides with no existing element. That way a bad proposal fails CI with a readable message, and the deployer doesn't have to run anything.

**Flow.**

1. **Input.** A gap from `dtpr-draft-datachain` (Phase 3 gap or the `suggested_elements` branch), or a cold request ("DTPR has nothing for X").
2. **Check it's really a gap.** Use `list_elements` / `get_elements` for the category. If an existing element fits, say so and stop. Use `get_schema` to confirm the category and the latest version.
3. **Draft.** English title and description in DTPR house style, with an inline Comprehension check when the rubric is available (D2). No other locales and no symbol.
4. **Strip anything private.** Like `dtpr-publish`, quotes from the deployer's documents are removed by default, and vendor and system names are generalized unless the person says they may be public. The PR is public and permanent.
5. **Preview and confirm.** Show the exact file, the PR title and body, and the target repo, and say that the title and body will also be posted as a public GitHub Discussion (D6). Ask. Never open the PR without a yes.
6. **Submit, by capability:**
   - `gh` is installed and authenticated: `gh repo fork Helpful-Places/dtpr --clone=false`, create a branch on the fork through `gh api` (refs + contents PUT, with no clone of the monorepo), then `gh pr create --repo Helpful-Places/dtpr --head <user>:<branch>` with a labelled body (`element-suggestion`).
   - No `gh` (Claude.ai, Cowork, or a machine without it): hand the person a prefilled GitHub "new file" URL on a fork, or the file and PR body to paste. The person submits it themselves.
7. **Report.** Give the PR URL and what happens next (a maintainer triages it, and the element may land in a later beta under a different id or wording).

**PR title and body.** The Discussion workflow copies both, so they are written for a public reader: the title is `Suggest element: <title_en> (<category_id>)`, and the body says, in plain language, what concept is missing, the kind of system it came up in, why the closest existing elements fall short, and a link to the proposal file. Nothing goes in the body that wasn't shown at the preview.

**As built (PR B).** The PR is opened without a label: `gh pr create --label` fails for someone without triage rights on the repository, so PR C labels suggestion PRs in a workflow instead. The fallback without `gh` is GitHub's new-file page (`/new/main/proposals/elements?filename=…&value=…`), which forks for a person who cannot push and leads to a PR. `proposals/verify.mjs` (`pnpm test:proposals`) runs in the plugin conformance workflow, which now also triggers on `proposals/**` and `api/schemas/**`. Merging a suggestion PR means "considered": it joins the backlog; `proposals/README.md` has the lifecycle. `dtpr` 1.1.0; `dtpr-studio` 1.0.1 for the comprehension-audit wording.

**Evals.** `suggest-element.evals.json` covers: a real gap leads to a PR; an existing element fits, so no PR; a confidential vendor doc means quotes are stripped and names generalized; there's no `gh`, so the skill falls back to a URL; the person says no at preview, so nothing is sent.

### Phase 4 — Maintainer intake (optional, can follow later)

- `.github/ISSUE_TEMPLATE`-style labels and a CODEOWNERS entry for `proposals/` so suggestion PRs reach a reviewer.
- **Incremental element changes become the default (D4).** `dtpr-element-design` reads a proposal file, or writes one when a maintainer starts from scratch. It drafts the full element (all locales, variables, symbol hand-off) and applies it as an edit to the **current** beta directory: one element YAML file, plus a symbol SVG when there is one. It runs `schema:validate` but not `schema:new`. A new beta version is cut only when a change can't be made in place (a category is added or retired, the datachain-type changes, or the beta needs freezing for a release). `dtpr-category-audit` and `dtpr-datachain-structure` keep their `schema:new` handoff, because their changes are structural. When the element lands, the same PR moves the proposal file to `proposals/elements/accepted/`, so the record of who asked for what, and why, stays in the repo.
- Before this lands, check what editing a beta in place breaks: the `content_hash` in `meta.yaml`, published datachains pinned to that version, and anything Clarable caches by version. If changing a beta in place isn't safe for removals or renames, limit in-place edits to **additions**.
- Optional `dtpr-triage-suggestion` skill in the studio: list open `element-suggestion` PRs, cluster duplicates, and recommend accept, merge into an existing element, or decline.

**As built (PR C).** `dtpr-element-design` reads a suggestion (proposal file, or `gh pr diff` of an open suggestion PR) and, on the maintainer's yes, writes an addition or same-meaning copy edit into the current beta: the element file, its symbol, and its translations into every locale of the beta in the same change (review found that `schema:validate` refuses a `*_reviewed` locale with any field missing, so English-only cannot land; a copy edit changes only the `en` row), then `schema:validate`, and only once it passes the proposal file moved to `accepted/` (or written there from an open PR's diff, or with `submitted_via: dtpr-element-design`) and `pnpm test:proposals`. It never commits. Retirements, renames, changes of meaning, and a stable newest version keep the `schema:new` handoff. The checks before landing: a beta's `content_hash` in `meta.yaml` is a zero placeholder until it is made stable, so in-place additions don't invalidate it; a datachain pinned to the beta keeps validating because every id it uses still exists with the same meaning; PR #348 already added eight elements to `dtpr@2026-09-01-beta` this way. The triage skill shipped as `dtpr-triage-suggestions`. Labels and Discussions come from a new `pull_request_target` workflow, `element-suggestion.yaml`, because the general Pull Request Workflow runs on `pull_request`, which gets no secrets on fork PRs; it never checks out PR code. The general workflow now skips proposal-only PRs, so nothing is opened twice. Found while building it: Discussions are disabled on the repository and the general workflow is disabled, so neither workflow opens a Discussion until a maintainer enables Discussions and sets `REPO_ID` and `CAT_ID`. CODEOWNERS for `proposals/` is left out until the maintainer handles are chosen. `dtpr-studio` 1.1.0.

### Phase 5 — Docs and distribution

- `apps/web/content/docs/developers/5.agent-skills/` splits into "For deployers" (install `dtpr`; describe, grade, publish, suggest) and "For maintainers" (install `dtpr-studio`). Add a page for `dtpr-suggest-element`. Update `0.index.md`, `1.install.md` and the skill pages.
- The bundled `.skill` zips move to `/skills/<plugin>/<version>/` (`dtpr-skills.zip`, `dtpr-studio-skills.zip`), and `/skills/manifest.json` lists both plugins. Pre-split downloads at `/skills/<version>/<file>` (on dtpr.io and dtpr.ai) redirect to the plugin that has that skill now, the renamed skill included. `verify.mjs`'s install-doc version check is per plugin.
- Root `README.md` line 65 is already stale ("two agent skills"). Rewrite it to name both plugins.
- `apps/web/content/docs/developers/7.changelog.md` and both plugin `CHANGELOG.md`s get the 1.0.0 entries, including a migration note: "`dtpr` no longer includes the schema-tier skills; install `dtpr-studio` from a clone."
- After merge, run `pnpm sync:plugin` so the Teams/Enterprise mirror gets 1.0.0.

## PR sequence

1. **PR A: split.** Phases 1, 2 and 5, with no new skill, so it can be reviewed as moves and rewrites. `dtpr` 1.0.0 and `dtpr-studio` 1.0.0.
2. **PR B: suggest.** `dtpr-suggest-element`, `proposals/` with its checker, and evals (`dtpr` 1.1.0).
3. **PR C: intake.** `dtpr-element-design` reads and writes proposals and edits the current beta in place, with labels and CODEOWNERS, and optionally the triage skill (`dtpr-studio` 1.1.0).

## Risks

- **Routing regressions.** Run the existing describe-system (renamed draft-datachain) and publish evals against the deployer plugin before and after PR A.
- **Spam or low-quality PRs.** The preview, the "is it really a gap" check, and CI validation all help. If volume becomes a problem, Phase 4 triage or an MCP-side `suggest_element` tool with rate limiting are the next steps.
- **Leaking confidential material** into a public PR. The strip-by-default step plus the explicit preview cover it, and an eval pins it.
- **The mirror's history check** after the directory shuffle. Verify with `pnpm sync:plugin --dry-run` before merging PR A.
