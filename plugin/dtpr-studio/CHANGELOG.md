# Changelog

## 1.1.1 — 2026-12-18

### Changed

- **Each skill carries the reference files it cites.** `dtpr-comprehension-audit`, `dtpr-datachain-structure`, `dtpr-category-audit`, `dtpr-element-design` and `dtpr-translate` read `references/comprehension-rubric.md` and `references/comprehension-block-template.md`; each now has a copy in its own `references/` folder, so the path resolves from the skill when it is installed on its own. `plugin/dtpr-studio/references/` stays the source: edit there, then run `pnpm sync:skills`.

## 1.1.0 — 2026-12-18

**A plugin for maintainers of DTPR.** `dtpr-studio` holds the skills that change DTPR itself. They were in the `dtpr` plugin until 0.5.0 (see `plugin/dtpr/CHANGELOG.md` for their history); `dtpr` is now for people deploying DTPR. Its first version is 1.1.0, released with `dtpr` 1.1.0.

### Added

- **Seven skills.** `dtpr-datachain-structure`, `dtpr-category-audit`, `dtpr-element-design`, `dtpr-symbol-design`, `dtpr-translate` and `dtpr-comprehension-audit`, moved from `dtpr` 0.5.0, route to `dtpr-draft-datachain` (the renamed `dtpr-describe-system`), `dtpr-publish` and `dtpr-suggest-element` as skills of the `dtpr` plugin. They say "one of seven in the `dtpr-studio` plugin".
- **`dtpr-triage-suggestions`** — new. Works through the element suggestions deployers send with `dtpr-suggest-element`: the open "Suggest element" PRs and the backlog in `proposals/elements/`. Checks each against the live schema, clusters duplicates, recommends consider, combine, covered, decline, or work on it now, and drafts the replies. Never merges, closes, labels, comments, or moves a file without a yes. Evals in `evals/triage-suggestions.evals.json`.
- **`research/`** — the corpus moves here and lives only here. The API does not serve it.
- **`references/`** — the comprehension rubric and block template. This is their source; `pnpm sync:skills` copies them, and `dtpr-comprehension-audit`, into `plugin/dtpr/`.
- **`LICENSE`** — Apache-2.0.

### Changed (from the skills in `dtpr` 0.5.0)

- **`dtpr-element-design`** — elements are added incrementally. It starts from a suggestion's proposal file as well as from a concept. An addition, or a copy edit that keeps an element's meaning, lands in place in the current beta on the maintainer's yes, complete: the element file (a copy edit changes only the `en` row and keeps the others), its symbol, its translations into every locale of the beta through `schema:translate extract`/`apply` (a reviewed locale must cover every field, so English-only cannot land), `schema:validate`, and only then the proposal record in `proposals/elements/accepted/` and `pnpm test:proposals`. It never commits. Retirements, renames, changes of meaning, and any change once the newest version is stable still hand off a `schema:new` line.
- **`dtpr-translate`** — fills the catalogs `schema:translate extract` wrote for the current beta and hands back a `schema:translate apply` line, with no `schema:new`, so an element landing in place is translated in place.
- **`dtpr-element-design`**, **`dtpr-translate`** — the example element path is `api/schemas/dtpr/2026-09-01-beta/elements/rule_based_logic.yaml`; the old one no longer existed.
- **`dtpr-comprehension-audit`** — when only `dtpr` is installed, offers `dtpr-suggest-element` for a missing element.
- Skills cite the rubric and template as `references/<slug>.md`, relative to the plugin root, and the corpus as `plugin/dtpr-studio/research/`.
