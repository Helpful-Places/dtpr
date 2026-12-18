---
name: dtpr-triage-suggestions
description: Triage the element suggestions people have sent to DTPR (Digital Trust for Places and Routines) — open "Suggest element" pull requests on Helpful-Places/dtpr and the backlog in `proposals/elements/` — for its maintainers. Use whenever a maintainer wants to review, sort, or answer suggestions. Triggers on phrases like "triage element suggestions", "what suggestions are open", "review the proposals backlog", "are any of these suggestions duplicates", "which suggestions should we work on next", "answer the suggestion PRs". Checks each suggestion against the live schema, clusters duplicates, recommends consider, combine, decline, or work on it now, and drafts the replies. Never merges, closes, labels, comments, or moves files without an explicit yes for that action. Hands a suggestion to work on to `dtpr-element-design`. See also — `dtpr-category-audit`, `dtpr-comprehension-audit`.
---

# Triage DTPR element suggestions

People deploying DTPR send in elements the taxonomy is missing with `dtpr-suggest-element` (in the `dtpr` plugin): each is a pull request on `Helpful-Places/dtpr` adding one file under `proposals/elements/`, talked through in the PR's comments. This skill helps a maintainer work through them: what is open, what is already covered, what duplicates what, and what to say back. The format and lifecycle of a suggestion are in `proposals/README.md`.

## When to use

- A maintainer wants to see the open suggestions and the backlog, or decide what to work on next.
- Several suggestions may describe the same concept.
- Suggestions need answering — accepted for the backlog, combined, or declined with a reason.

## Sibling routing

This skill is one of seven in the `dtpr-studio` plugin, for maintainers working on DTPR itself.

- **`dtpr-element-design`** — a suggestion is ready to become an element. It reads the proposal file, drafts the element, and lands it in the current beta.
- **`dtpr-category-audit`** — several suggestions point at the same category; the category may need an audit rather than one-off additions.
- **`dtpr-comprehension-audit`** — a suggestion's wording needs a proper grade.

## What this skill must never do

Every action here is public: replies land on a public PR, and closing a PR tells its author no. So:

- **Never merge, close, label, comment, or move a file without an explicit yes** to that action, for that suggestion, with the exact text shown.
- **Never edit a contributor's branch.**
- **Never decline without a reason** the author can act on: the element that covers it, the suggestion it duplicates, or why it is out of scope.

## Workflow

### Phase 1 — Gather

Probe `gh auth status` first; without `gh`, ask the user to paste the list and files, and continue.

- **Open suggestions** — `gh pr list --repo Helpful-Places/dtpr --state open --search "Suggest element in:title" --json number,title,author,createdAt,url,statusCheckRollup`. For each, `gh pr diff <n> --repo Helpful-Places/dtpr` gives the file, `gh pr view <n> --repo Helpful-Places/dtpr --comments` the conversation and review summaries, and `gh api --paginate repos/Helpful-Places/dtpr/pulls/<n>/comments` for the comments left on lines of the file, which `gh pr view --comments` does not show.
- **Backlog** — the files directly in `proposals/elements/` of the clone (merged suggestions not yet acted on). `accepted/` and `declined/` are history; read them only to spot a suggestion that repeats one already decided.
- **Schema** — `list_schema_versions`, then `get_schema` with `include: "manifest"` for the newest version.

### Phase 2 — Check each suggestion

For each one:

1. **Still a gap?** `list_elements` in its category and by its key words, `get_elements` for the closest. An element added since the suggestion was made may cover it.
2. **Well formed?** For an open PR, the proposal check is the PR's own CI result: in `statusCheckRollup`, the check named `Offline plugin conformance` (workflow `Plugin conformance`) must be `SUCCESS` for the PR's current head; treat a missing, pending, or failed check as unverified and say so. `pnpm test:proposals` in the clone only sees files in the clone, not the one in the PR's diff. For a backlog file, run `pnpm test:proposals`. Either way, the category fits the concept.
3. **Public-facing?** It says something a person affected by a system would want to know, in plain words, not an implementation detail.

### Phase 3 — Cluster

Group suggestions that describe the same concept, even under different ids, titles, or categories. Within a cluster, pick the clearest as the one to keep and list what the others add (another system class, a sharper description).

### Phase 4 — Recommend

One recommendation per suggestion or cluster:

| Recommendation | When | What happens on a yes |
| --- | --- | --- |
| **Consider** | A real gap, well formed. | Merge the PR: it joins the backlog. |
| **Combine** | It duplicates another open or backlog suggestion. | Reply pointing to the one kept; close this PR, or merge and fold its file into the kept one. |
| **Covered** | An existing element already says it. | Reply naming the element and how to use it; close the PR. |
| **Decline** | Out of scope (a category, an edit, an implementation detail) or not a public-facing claim. | Reply with the reason and, if there is one, where to raise it instead; close the PR, or move a backlog file to `proposals/elements/declined/` with a closing note. |
| **Work on it now** | High value and ready. | Hand to `dtpr-element-design` with the proposal file. |

Order the list by how much each suggestion would help: how many systems or suggesters it came up for, and how public-facing the gap is.

### Phase 5 — Draft replies and act

For each recommendation, draft the reply in plain language for the suggestion's author, who is not a DTPR maintainer: what was decided, why, and what happens next. Show it with the action it goes with. Act only on a yes to that pair: `gh pr comment`, `gh pr merge`, `gh pr close --comment`, `gh pr edit --add-label`, or a `git mv` in the clone (never committed by this skill).

## Output

A table of every suggestion (PR or backlog file, concept, category, recommendation, one-line reason), the clusters, and the drafted replies. Close by asking which actions to take, and whether to hand the top suggestion to `dtpr-element-design`.

## Tool reference

| Phase | Tool | Purpose | Kind |
| --- | --- | --- | --- |
| 1 | `gh` | List suggestion PRs, read their files and all their comments, line comments included; in Phase 5, comment, merge, close, label. Optional; without it the user pastes and acts. | Host (optional) |
| 1 | `Read` | Read the backlog files in `proposals/elements/`. | Host |
| 1 | `list_schema_versions`, `get_schema` | The newest version and its categories. | MCP |
| 2 | `list_elements`, `get_elements` | Whether an element now covers the suggestion. | MCP |

## Non-goals

- Drafting the element. That is `dtpr-element-design`, from the proposal file.
- Writing to `api/schemas/`.
- Suggesting elements. Deployers do that with `dtpr-suggest-element`; a maintainer with an idea starts in `dtpr-element-design`.
