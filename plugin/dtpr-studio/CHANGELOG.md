# Changelog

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
