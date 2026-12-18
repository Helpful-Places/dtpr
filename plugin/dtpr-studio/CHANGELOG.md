# Changelog

## 1.1.0 — 2026-12-18

### Added

- **`dtpr-triage-suggestions`** — a seventh skill. Works through the element suggestions deployers send with `dtpr-suggest-element`: the open "Suggest element" PRs and the backlog in `proposals/elements/`. Checks each against the live schema, clusters duplicates, recommends consider, combine, covered, decline, or work on it now, and drafts the replies. Never merges, closes, labels, comments, or moves a file without a yes. Evals in `evals/triage-suggestions.evals.json`.

### Changed

- **`dtpr-element-design`** — elements are added incrementally. It starts from a suggestion's proposal file as well as from a concept. An addition, or a copy edit that keeps an element's meaning, lands in place in the current beta on the maintainer's yes, complete: the element file (a copy edit changes only the `en` row and keeps the others), its symbol, its translations into every locale of the beta through `schema:translate extract`/`apply` (a reviewed locale must cover every field, so English-only cannot land), `schema:validate`, and only then the proposal record in `proposals/elements/accepted/` and `pnpm test:proposals`. It never commits. Retirements, renames, changes of meaning, and any change once the newest version is stable still hand off a `schema:new` line.
- **`dtpr-element-design`**, **`dtpr-translate`** — the example element path is `api/schemas/dtpr/2026-09-01-beta/elements/rule_based_logic.yaml`; the old one no longer existed.
- **`dtpr-translate`** — fills the catalogs `schema:translate extract` wrote for the current beta and hands back a `schema:translate apply` line, with no `schema:new`, so an element landing in place is translated in place.
- Skills say "one of seven in the `dtpr-studio` plugin".
- **`.claude-plugin/plugin.json`** — version bumped to 1.1.0. **`.mcp.json`** — `User-Agent` synced to `dtpr-studio-claude-plugin/1.1.0`.

## 1.0.1 — 2026-12-18

### Changed

- **`dtpr-comprehension-audit`** — when only `dtpr` is installed, offers `dtpr-suggest-element` (new in `dtpr` 1.1.0) for a missing element.
- **`.claude-plugin/plugin.json`** — version bumped to 1.0.1. **`.mcp.json`** — `User-Agent` synced to `dtpr-studio-claude-plugin/1.0.1`.

## 1.0.0 — 2026-12-18

**A plugin for maintainers of DTPR.** `dtpr-studio` holds the skills that change DTPR itself. They were in the `dtpr` plugin until 0.5.0 (see `plugin/dtpr/CHANGELOG.md` for their history); `dtpr` is now for people deploying DTPR.

### Added

- **Six skills:** `dtpr-datachain-structure`, `dtpr-category-audit`, `dtpr-element-design`, `dtpr-symbol-design`, `dtpr-translate` and `dtpr-comprehension-audit`, moved from `dtpr` 0.5.0. They route to `dtpr-draft-datachain` (the renamed `dtpr-describe-system`) and `dtpr-publish` as skills of the `dtpr` plugin.
- **`research/`** — the corpus moves here and lives only here. The API does not serve it.
- **`references/`** — the comprehension rubric and block template. This is their source; `pnpm sync:skills` copies them, and `dtpr-comprehension-audit`, into `plugin/dtpr/`.
- **`LICENSE`** — Apache-2.0.

### Changed

- Skills cite the rubric and template as `references/<slug>.md`, relative to the plugin root, and the corpus as `plugin/dtpr-studio/research/`.
