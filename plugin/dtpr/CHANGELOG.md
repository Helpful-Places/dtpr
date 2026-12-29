# Changelog

## 1.1.1 — 2026-12-18

**The skills install on more hosts.** Nothing changes in what they do.

### Changed

- **`dtpr-draft-datachain` is 42% shorter** (14,998 characters, from 25,770), under the 20,000 that Microsoft 365 Copilot accepts for a skill. Every rule stays; the cuts are repetition, a host-by-host note on file and URL tools (the skill now tries a tool when it needs it and asks for excerpts when it can't), and a tool table that repeated the workflow. `authoring_provenance.model` is now the id of whatever model is running, not a Claude id.
- **`dtpr-comprehension-audit` carries its rubric and output template** in `skills/dtpr-comprehension-audit/references/`. Installed on its own (`npx skills`, a `.skill` download, Gemini CLI, Copilot), it used to arrive without them. `pnpm sync:skills` writes the copies and `pnpm test:plugin` checks them, and checks that every `dtpr` skill stays under 20,000 characters.

## 1.1.0 — 2026-12-18

**The plugin splits in two.** `dtpr` is now for people deploying DTPR: describe a system as a datachain, check that it reads clearly, publish it, and suggest the elements DTPR is missing. The skills that change DTPR itself move to a new plugin, `dtpr-studio`, for its maintainers. A deployer no longer gets five taxonomy-authoring skills competing with the one they came for, or handoffs to `schema:new` in a repository they don't have.

### Breaking

- **`dtpr-describe-system` is renamed `dtpr-draft-datachain`.** The name says what it produces, and that it is a draft a person reviews. Its description keeps "describe this AI system" and the other phrasings people use, so routing is unchanged. `api.dtpr.io` still answers the MCP prompt `dtpr-describe-system` until 2.0.0. Copies uploaded by hand (a Claude.ai organization, Claude Desktop) don't update themselves: replace them with the 1.1.0 download.
- **`dtpr-datachain-structure`, `dtpr-category-audit`, `dtpr-element-design`, `dtpr-symbol-design` and `dtpr-translate` move to `dtpr-studio`**, with the research corpus. Maintainers install it from a clone of the repository: `/plugin marketplace add ./`, then `/plugin install dtpr-studio`.

### Added

- **`dtpr-suggest-element`** — sends a gap in the taxonomy to DTPR's maintainers as a pull request on `Helpful-Places/dtpr` that adds one proposal file under `proposals/elements/`, without a clone, a schema version, translations, or a symbol. It checks against the live schema that no element already covers the concept and that no open suggestion does, drafts the English title and description, removes quotes, vendor and system names, and other private detail by default, shows the exact file, PR title and body, and opens the PR only after an explicit yes. It uses `gh` when it is signed in (forking when the person cannot push, and adding the file through the API without cloning), and otherwise hands over a link to GitHub's new-file page with the file filled in. The suggestion is talked through in the PR's comments.
- **`evals/suggest-element.evals.json`**.

### Changed

- **`dtpr-draft-datachain`** — no research step: a datachain never needed the corpus, which only ever added a citation to the narrative, and the research behind each element already reaches the datachain through the element's own citation. Phase 0 probes only `Read` and `WebFetch`. A datachain can now be drafted in any locale of `manifest.locales`, or several: element copy comes from the schema, and the skill translates the instance's own text (title, description, `localized_text` variable values, action labels), then lists every machine-translated row for review. A missing element is offered to `dtpr-suggest-element`; other gaps in the taxonomy are named for the DTPR maintainers.
- **`dtpr-publish`** — routes to the `dtpr` skills only. A datachain that needs an element the schema lacks is offered to `dtpr-suggest-element`.
- **`dtpr-comprehension-audit`** — ships, identical, in both plugins. Its source is `plugin/dtpr-studio/`; `pnpm sync:skills` copies it and `references/` here, and `pnpm test:plugin` fails if the copy drifts. Its corpus lookup runs only where the corpus is reachable, and it offers `dtpr-suggest-element` for a missing element.
- **`LICENSE`, `plugin.json` `license`** — the plugin is Apache-2.0, like the rest of the repository. The private mirror holds only this directory, so it had no licence file until now.
- **`evals/`** — `draft-datachain.evals.json` (was `describe-system.evals.json`) adds two multilingual prompts. The conformance check moved to `plugin/verify.mjs` and checks both plugins.
- **`.claude-plugin/plugin.json`** — version bumped to 1.1.0. **`.mcp.json`** — `User-Agent` synced to `dtpr-claude-plugin/1.1.0`.

## 0.5.0 — 2026-12-14

**A person on their own is a Customer.** Clarable no longer has a separate kind of account for someone who signs up alone: that person is a Customer of one. `dtpr-publish` follows, and what it called a Commons page is a Disclosure.

### Changed

- **`dtpr-publish`** — everyone who signs in has a Customer, so the skill no longer branches on whether there is one. A Disclosure belongs to the Customer: the list shows every page the Customer's Users published, and before the first write to either destination the skill names the Customer. It calls the renamed tools `create_disclosure`, `list_disclosures` and `delete_disclosure`. The daily limit applies to Customers on the Commons Plan. When publishing a Technology's page is refused because the Customer has no website on Clarable, or is on the Commons Plan and its site has not published that page before, the skill relays the reason and offers a Disclosure.
- **`evals/verify.mjs`** — `CLARABLE_TOOLS` holds the three new names. `Helpful-Places/hp-app` changed its fixture in step.
- **`evals/publish.evals.json`** — two prompts no longer say "Commons page".
- **`README.md`** — the Publishing section describes the two destinations as they are now.
- **`.claude-plugin/plugin.json`** — version bumped to 0.5.0.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.5.0`.

## 0.4.0 — 2026-12-04

**Publish a datachain.** A new eighth skill, `dtpr-publish`, takes a finished datachain and publishes it on Clarable: as a public page on Clarable Commons with its own link, or as a Technology in an organization's Clarable Inventory. Until now the studio ended at a validated JSON in the chat.

### Added

- **`dtpr-publish`** — checks who is signed in to Clarable, validates the datachain, picks the destination, shows everything that would become public (including the `authoring_provenance` block) and waits for an explicit yes. For Commons it says three things before every publish: the page is public, it cannot be edited afterwards, and it is published under CC BY 4.0. Passages quoted from the person's own documents are left out of a Commons page unless they say they may publish them. Saving to an Inventory and publishing the page on the organization's website are separate, separately confirmed steps. Also lists and deletes the person's Commons pages.
- **`.mcp.json`** — a second remote server, `clarable`, at `https://api.clarable.com/mcp`. It signs people in with OAuth; nothing is sent to it until a person signs in. The other seven skills do not use it.
- **`evals/publish.evals.json`** — triggers for the new skill, with cross-sibling entries against `dtpr-describe-system` and `dtpr-comprehension-audit`.

### Changed

- **`dtpr-describe-system`** — the closing question offers to publish, routing to `dtpr-publish`. It does not publish itself.
- **All seven existing `SKILL.md` files** — sibling routing names `dtpr-publish`.
- **`evals/verify.mjs`** — the tool-name check also accepts `CLARABLE_TOOLS`, the names of Clarable's tools, which live in another repository. `Helpful-Places/hp-app` holds the same list in a fixture its request spec asserts against the server. The two lists are kept identical by hand: nothing reads across the repositories, so renaming a tool means changing both. The `.mcp.json` check requires the `clarable` server to be `https` and to carry no `Authorization` header.
- **`README.md`, both `marketplace.json` files** — seven skills become eight.
- **`.claude-plugin/plugin.json`** — version bumped to 0.4.0.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.4.0`.

## 0.3.4 — 2026-10-20

**Symbols are saved into the schema version.** The legacy `app/` site, and with it `app/public/dtpr-icons/symbols/`, is removed. Symbols live with the schema release they belong to.

### Changed

- **`dtpr-symbol-design`** — reads sibling symbols from, and gives the save path into, `api/schemas/<type>/<version>/symbols/<symbol_id>.svg` instead of `app/public/dtpr-icons/symbols/`. Phase 0 now pins the target `-beta` version, with a `schema:new` handoff when there is no draft yet.
- **`dtpr-element-design`, `README.md`** — same path; the hand-off to `dtpr-symbol-design` names the target version.
- **`.claude-plugin/plugin.json`** — version bumped to 0.3.4.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.3.4`.

## 0.3.3 — 2026-10-16

**Docs move to dtpr.io.** The hosted reference for the skills now lives in the website's developer docs at `dtpr.io/docs/developers/agent-skills`, replacing the retired dtpr.ai microsite. No skill behaviour changes.

### Changed

- **All seven `SKILL.md` files and `README.md`** — MCP tool reference links point at `https://dtpr.io/docs/developers/mcp-server/tools/…` instead of `dtpr.ai/mcp/tools/…`. `dtpr-describe-system` now sends users to the taxonomy explorer at `dtpr.io/taxonomy` and the `render_datachain` tool in place of the retired dtpr.ai datachain visualizer; its Phase 0 `WebFetch` probe targets `https://dtpr.io/`.
- **`evals/verify.mjs`** — the install-doc version check reads `apps/web/content/docs/developers/5.agent-skills/1.install.md`.
- **`.skill` bundles** — packaged by `apps/web/scripts/build-skills.ts` during the website build and served from `dtpr.io/skills/<version>/`.
- **`.claude-plugin/plugin.json`** — version bumped to 0.3.3.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.3.3`.

## 0.3.2 — 2026-05-18

**Per-element authoring provenance on the thin DatachainInstance.** `dtpr-describe-system` now always captures `authoring_provenance.element_provenance[<element_id>]` — per-pick `rationale`, qualitative `confidence` (`high` / `medium` / `low`), `source_references` (verbatim quotes lifted from the loaded artifacts, with optional locator), and `variable_rationale` — and emits it on the thin `DatachainInstance` it produces. Verbatim quotes from a PDF or URL now land in the JSON itself, not just the prose narrative, so reviewers and the resolved-form renderer can audit each element pick against the source it was drawn from.

### Changed

- **`dtpr-describe-system`** — Phase 3 grew a "Capture per-element authoring provenance" sub-step that runs by default on every session. Phase 4's default flow emits a thin instance + `authoring_provenance: { kind: 'ai_generated', model, generated_at, element_provenance }`. The previous resolved-form path is now an explicit opt-in branch, taken only when the user asks the skill to propose new elements inline; that branch switches to `ResolvedDatachainInstance` + `validate_resolved` and is the only path that populates `suggested_elements` or `schema_snapshot`. Phase 5 picks the matching validator (`validate_datachain` for the thin form, `validate_resolved` for the opt-in form); both enforce orphan-key rules on `authoring_provenance.element_provenance` and `variable_rationale`. Tool reference table updated to list `resolve_datachain` + `validate_resolved` for the opt-in branch.
- **`evals/verify.mjs`** — `authoring_provenance`, `element_provenance`, `element_provenance_unknown_element`, `source_references`, `variable_rationale`, `variable_rationale_unknown_variable`, `schema_snapshot`, `suggested_elements`, `schema_version`, `created_at`, and `generated_at` added to the `knownNonTools` allowlist. These are `DatachainInstance` / `ResolvedDatachainInstance` field names and validator error codes that now appear in the describe-system skill's prose; they are not MCP tools.
- **`.claude-plugin/plugin.json`** — version bumped to 0.3.2.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.3.2`.

## 0.3.1 — 2026-05-17

**Description trim for Claude Desktop's 1024-char cap.** Six of seven skills had `description:` fields that exceeded the per-skill cap Claude Desktop enforces on upload, blocking installation. The fat was the repeated `For X use sibling-A; for Y use sibling-B; …` block — already documented in each SKILL.md body's "Sibling routing" section. Compressed to a single `See also: …` line; trigger phrases and the "what it does" framing are untouched so dispatch fidelity is preserved.

### Changed

- **`dtpr-translate`** — 1552 → 963 chars. Dropped the implementation-detail sentence on `get_schema.manifest.locales`; collapsed sibling-routing to `See also`.
- **`dtpr-element-design`** — 1355 → 880 chars. Locale-skeleton clause tightened; symbol hand-off kept as a single sentence since it is a genuine workflow dependency, not a router note.
- **`dtpr-datachain-structure`** — 1341 → 1015 chars. Sibling-routing collapsed to `See also`.
- **`dtpr-category-audit`** — 1282 → 921 chars. Sibling-routing collapsed to `See also`.
- **`dtpr-symbol-design`** — 1129 → 854 chars. Sibling-routing collapsed; `dtpr-element-design` hand-off framing retained as a parenthetical because that is the primary inbound path.
- **`dtpr-comprehension-audit`** — 1128 → 896 chars. Sibling-routing collapsed to `See also`.
- **`dtpr-describe-system`** — unchanged (already 998 chars).
- **`.claude-plugin/plugin.json`** — version bumped to 0.3.1.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.3.1`.

### Added

- **`dtpr-ai/scripts/build-skills.ts`** — build-time packager. Validates each `SKILL.md` frontmatter (description ≤ 1024 chars, name matches dir), zips each skill into a `.skill` file, builds a single combined `dtpr-skills.zip` with all seven, and emits `manifest.json` with file sizes and SHA-256 digests. Wired into `dtpr-ai`'s `prebuild` script so every site deploy ships fresh artifacts. Outputs land at `dtpr-ai/public/skills/<version>/` and are served from the same path on `dtpr.ai`.
- **dtpr.ai install page** — new section under Install for Claude Desktop / Claude.ai users, linking the per-skill `.skill` zips and the combined bundle. The plugin-install path (Claude Code marketplace) remains the recommended one-click flow.

## 0.3.0 — 2026-05-07

**Symbol-design skill split out.** Symbol drafting is no longer mixed into element drafting. The new sibling produces multiple variants per round with a local HTML preview, so a session can compare silhouette strategies before committing to one icon.

### Added

- **`dtpr-symbol-design`** — symbol-tier skill. Proposes three SVG variants per round across distinct silhouette strategies (object/action/frame, stroke/filled/hybrid, single/relation/contained), writes them with a `prefers-color-scheme`-aware HTML preview to `.context/dtpr-symbols/<symbol_id>/` (or OS tmp fallback), grades each variant with a 2–3 sentence legibility note, and on user pick runs a tightening pass before emitting the final cleaned SVG and save path. Inlines variant SVGs into the preview HTML so `currentColor` resolves against the surrounding page rather than against the SVG document's own default.
- **`evals/symbol-design.evals.json`** — five `should_trigger` prompts (new SVG, redesign, three-options, sign-scale iteration, draft-for-rights-element) plus four cross-sibling negatives covering element design, category audit, and comprehension audit.

### Changed

- **`dtpr-element-design`** — Phase 4 reduced from a full SVG drafting protocol (house-style rules, sibling-read, two drawing approaches, composition cues, inline output) to a one-disposition hand-off: reuse an existing symbol, draft a new one via `dtpr-symbol-design`, or iterate via `dtpr-symbol-design`. Description router updated. Sibling routing widened to seven peers. Output template's **Symbol** section is now a hand-off line; the SVG fenced block is gone.
- **`evals/element-design.evals.json`** — the existing `generate-svg-icon` negative is now `cross-sibling:dtpr-symbol-design:generate-svg-icon`. Added a second cross-sibling negative for redesigning the `cloud_storage` icon.
- **`evals/verify.mjs`** — `symbol_id` and `cloud_storage` added to the `knownNonTools` allowlist; both are domain terms that appear in SKILL.md prose and are not MCP tool names.
- **`.claude-plugin/plugin.json`** — version bumped to 0.3.0.
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.3.0`.
- **`README.md`** — skill table expands to seven rows (`dtpr-symbol-design` and the previously undocumented `dtpr-translate` from 0.2.1). Hand-off note clarifies that the symbol skill writes only into the preview root, never into `app/public/dtpr-icons/symbols/`.

## 0.2.1 — 2026-05-06

Plugin metadata bump to bust client caches after the SVG-symbol and translation work shipped at the schema layer in (#281). No skill-side changes.

## 0.2.0 — 2026-04-20

**DTPR authoring studio.** The plugin expands from a two-skill pair into a five-skill authoring studio backed by a shared rubric and a file-based research corpus.

### Added

- **`dtpr-datachain-structure`** — meta-structure schema-tier skill. Critiques or proposes changes to the datachain-type shape itself (categories, requirements, retirement). Emits the `pnpm schema:new` handoff. Inlines a Comprehension check.
- **`dtpr-category-audit`** — category-tier schema skill. Audits one category's element collection for coherence, overlap, and gaps. Inlines a Comprehension check.
- **`dtpr-element-design`** — element-tier schema skill. Drafts, edits, or retires one element as a YAML fragment skeleton; emits a symbol direction as prose (not SVG). Inlines a Comprehension check.
- **`dtpr-comprehension-audit`** — standalone comprehension skill. Grades an element, category, datachain-instance, or pasted content against the public-comprehension rubric.
- **`references/comprehension-rubric.md`** — shared qualitative rubric (audience fit, plain-language, symbol legibility, ambiguity flags, locale coverage, variable-substitution clarity, overlap and distinctness).
- **`references/comprehension-block-template.md`** — exact output shape schema-tier skills inline.
- **`research/` corpus** — file-based author-seeded knowledge base with an append-only `INDEX.md`. Entries carry `source`, `date_accessed`, `authority_tier` (8-value enum), and `applicability_tags` frontmatter. `_`-prefixed entries are git-ignored for privacy.

### Changed

- **`dtpr-describe-system`** — prepended **Phase 0 — Inventory and classify** for artifact-aware multi-host operation. Trial-call-and-degrade probe for `Read`, `WebFetch`, `Task`, `Write`. Size-band classification for PDFs/URLs (verbal / ≤2k / 2–10k / 10–20k / >20k). Budget-overflow structured ask. Inserted an optional corpus-lookup step between Phase 2 and Phase 3. Sibling routing updated to the four-way split.
- **`evals/verify.mjs`** — now validates corpus entry filenames + frontmatter, INDEX.md shape + append-only integrity against the merge base with `origin/main`, and cross-sibling symmetry (`cross-sibling:<skill>:<positive-id>` negatives must match a `should_trigger` on the named sibling). MCP tool-name scan now covers `api/src/mcp/tools/*.ts` so `render_datachain` is recognized.
- **`.claude-plugin/plugin.json`** — version bumped to 0.2.0; description expanded to "authoring studio".
- **`.mcp.json`** — `User-Agent` header synced to `dtpr-claude-plugin/0.2.0`.
- **`README.md`** — five-skill table, per-host capability matrix, Research corpus and References sections, expanded troubleshoot rows.

### Removed

- **`dtpr-schema-brainstorm`** — retired. Its responsibilities split into `dtpr-datachain-structure`, `dtpr-category-audit`, and `dtpr-element-design`. Eval prompts ported: `llm-hallucination`, `third-party-processor`, `retire-element` → `dtpr-element-design`; `generative-output` → `dtpr-datachain-structure`; `accountable-deep-dive` → `dtpr-category-audit`. Straddler prompts also appear as `cross-sibling:*` negatives on the skills they could plausibly fire on.

## 0.1.0 — 2026-04-17

Initial release.

- **`dtpr-describe-system`** — describes an AI system as a schema-validated DTPR datachain.
- **`dtpr-schema-brainstorm`** — brainstorms schema edits (categories, elements, variables, locale coverage).
- Remote MCP at `https://api.dtpr.io/mcp` auto-registered via `.mcp.json`.
- Offline conformance check via `pnpm test:plugin` (Node-builtins-only).
