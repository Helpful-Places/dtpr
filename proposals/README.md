# Proposals

Small, reviewable requests to change DTPR's taxonomy, made by the people who use it. Each one is a file a pull request adds; the Discussion the PR opens is where the change is talked through in public.

## Element suggestions — `proposals/elements/`

Someone describing a real system found a concept DTPR has no element for. The `dtpr-suggest-element` skill (in the `dtpr` plugin) writes the file and opens the PR, without the person cloning this repository, choosing a schema version, translating, or drawing a symbol. Those stay maintainer work.

One file per suggestion, named `<YYYY-MM-DD>-<proposed_id with - for _>.md`:

```markdown
---
kind: element-suggestion
schema_version: dtpr@2026-09-01-beta
category_id: processing
proposed_id: hallucination_check
title_en: Hallucination Check
description_en: Checks the system's generated answers against its sources before showing them, and withholds answers it cannot support.
closest_existing: [language_models, rule_based_logic]
system_class: municipal permitting assistant
submitted_via: dtpr-suggest-element/1.1.0
---

## Why DTPR needs this

## Where it came up

## Why the closest elements fall short
```

| Field | Required | Meaning |
| --- | --- | --- |
| `kind` | yes | `element-suggestion`. |
| `schema_version` | yes | The version the gap was found against, as `<type>@<date>[-beta]`. Must exist under `api/schemas/`; once `schema:promote` makes that beta stable, an open suggestion is checked against the stable version and keeps the version it was written against. |
| `category_id` | yes | The category the element belongs in. Must exist in that version. |
| `proposed_id` | yes | snake_case. Must not already be an element in that version. Maintainers may rename it. |
| `title_en`, `description_en` | yes | English only, one line each, in DTPR's plain public register. |
| `closest_existing` | yes | `[id, …]` — the elements considered and found wanting. Each must exist. `[]` when none came close. |
| `system_class` | yes | The kind of system it came up in, generalized: no vendor or product names unless the submitter says they may be public. |
| `submitted_via` | no | The skill and version that wrote the file, or `hand`. |

`pnpm test:proposals` checks every file (`proposals/verify.mjs`), and CI runs it on every PR that touches `proposals/`.

### Lifecycle

1. **Suggested** — the PR adds the file. The `Element suggestion` workflow labels it `element-suggestion` and opens its Discussion, also for PRs from forks.
2. **Considered** — a maintainer merges the PR: the suggestion joins the backlog in `proposals/elements/`. Merging means "worth working on", not "accepted as written". A suggestion that isn't is closed with a reason instead.
3. **Accepted** — a maintainer turns the suggestion into an element (with `dtpr-element-design` in the `dtpr-studio` plugin), adds it to the current beta, and in the same PR moves the file to `proposals/elements/accepted/`, so the record of who asked for what, and why, stays here.
4. **Declined** — a considered suggestion that doesn't become an element moves to `proposals/elements/declined/` with a closing note on why.

Maintainers work through open suggestions and the backlog with `dtpr-triage-suggestions` (in `dtpr-studio`).

Files in `accepted/` and `declined/` are checked for shape only: once an element exists, its id is expected to collide.
