---
name: dtpr-suggest-element
description: Suggest a new DTPR (Digital Trust for Places and Routines) element to the DTPR maintainers, as a pull request on Helpful-Places/dtpr that adds one small proposal file. Use whenever a person describing or publishing a real system finds a concept DTPR has no element for — a gap `dtpr-draft-datachain` named, a proposed element in a datachain's `suggested_elements`, or a cold "DTPR has nothing for X". Triggers on phrases like "suggest an element", "ask DTPR to add an element for X", "send this gap to the DTPR maintainers", "DTPR is missing an element for our system", "open a PR suggesting this element", "propose this to the DTPR repo". Checks the gap is real against the live schema, drafts the English title and description, removes anything private, shows the exact file and PR text, and opens the PR only after an explicit yes — through `gh` when it is available, otherwise by handing over a prefilled GitHub link. Does not edit the schema, translate, or draw symbols — maintainers do that after review.
---

# Suggest a DTPR element

This skill turns a gap in the DTPR taxonomy — a concept a real system needs that no element captures — into a **suggestion the DTPR maintainers can review**: a pull request on [`Helpful-Places/dtpr`](https://github.com/Helpful-Places/dtpr) that adds one proposal file under `proposals/elements/`. The person suggesting it does not need a clone of the repository, `pnpm`, a schema version of their own, translations, or a symbol. Turning the suggestion into an element is maintainer work, done after review.

The format of the file and what happens to it afterwards are in `proposals/README.md` in the repository. A GitHub Discussion opens automatically for every PR to the repository, with the PR's title and body: the suggestion is discussed in public.

## When to use

- `dtpr-draft-datachain` named a gap — no element for a concept the system needs — and the person wants to send it to the maintainers.
- A datachain carries `suggested_elements` (elements proposed in a session, not in the schema) and the person wants one of them considered for DTPR itself.
- The person says DTPR is missing an element, without a datachain in hand.

## Sibling routing

This skill is one of four in the `dtpr` plugin, which is for people deploying DTPR.

- **`dtpr-draft-datachain`** — the person wants a datachain for their system. A gap found there is this skill's usual input; the datachain itself is the sibling's work.
- **`dtpr-publish`** — the person wants to publish a datachain. A datachain that needs a suggested element cannot be published until the element exists in the schema; say so.
- **`dtpr-comprehension-audit`** — the person wants the suggested wording graded in depth. Phase 3 already runs a light check.

Suggesting a new category, a change to an existing element, a retirement, or a new locale is out of scope: say so, and suggest the person open a Discussion on the repository instead.

## What this skill must never do

The PR is public and permanent: its title and body are copied into a public Discussion, and closing it does not erase them. So:

- **Never open the PR without an explicit yes** to the exact file, title, and body shown in Phase 5. A yes to something else (a datachain, an earlier draft) is not a yes to this.
- **Never put private material in it by default.** Quotes from the person's documents, vendor and product names, internal system names, people's names, and contact details are left out unless the person says, for each, that it may be public.
- **Never invent evidence.** The rationale comes from what the person said or the documents they gave; if there is little, the suggestion says less.
- **Never edit `api/schemas/`,** draft other locales, or draw a symbol.

## Workflow

### Phase 1 — Collect the gap

From the conversation (a `dtpr-draft-datachain` gap, a `suggested_elements` entry) or by asking, establish:

- **The concept** — in a sentence, what the system does or has that needs saying.
- **The category** it belongs in.
- **The kind of system** it came up in, in general terms ("a municipal permitting assistant", not the product's name).
- **Why it matters to the public** — what a person affected by the system would not know without it.

Ask at most three questions. One suggestion per run; if there are several gaps, do them one at a time.

### Phase 2 — Check that the gap is real

| Step | Tool | Notes |
| --- | --- | --- |
| Current version | `list_schema_versions` | The newest version, stable before beta. The suggestion is made against it. |
| Categories | `get_schema` with `include: "manifest"` | Confirm the category exists; if the concept fits another one better, say so and use that. |
| Candidates | `list_elements` with `category_id`, then with `query` | Search the category, then the whole version by the concept's key words. |
| Bodies | `get_elements` | Read the closest candidates in full. |

If an existing element covers the concept, **stop**: name it, show its description, and suggest using it (with `dtpr-draft-datachain` when there is a datachain to fix). If one comes close but falls short, record it in `closest_existing` with a sentence on why it falls short. Also check that no open suggestion already covers it: list `proposals/elements/` on GitHub (`gh api repos/Helpful-Places/dtpr/contents/proposals/elements` when `gh` is available, or the page `https://github.com/Helpful-Places/dtpr/tree/main/proposals/elements`) and the open PRs titled "Suggest element:". If one does, point the person to it: adding their case to its Discussion helps more than a duplicate.

### Phase 3 — Draft

- **`proposed_id`** — snake_case, specific, not already an element. Maintainers may rename it.
- **`title_en`** — a few words, in the style of the category's existing titles.
- **`description_en`** — one or two plain sentences for a member of the public, in the register of the existing descriptions in that category: what the system does, not how it is built. No jargon a sign-reader would not know.
- **Body sections** — *Why DTPR needs this* (what the public loses without it), *Where it came up* (the generalized system class and situation), *Why the closest elements fall short* (one line per `closest_existing` id).

Run a light comprehension check on the title and description: would a person who has never heard of the system understand it, and could it be confused with an existing element? Fix what fails before Phase 4. For a deeper grade, offer `dtpr-comprehension-audit`.

### Phase 4 — Remove anything private

Go through the draft and take out, or generalize:

- verbatim quotes from the person's documents (paraphrase what the document establishes instead);
- vendor, product, and internal system names (use the system class);
- names of people, organizations' internal teams, and contact details;
- anything the person marked confidential.

Tell the person what you removed or generalized. Keep any of it only if the person says it may be public.

### Phase 5 — Preview and confirm

Show, exactly as they will be submitted:

1. **The file path** — `proposals/elements/<YYYY-MM-DD>-<proposed-id-with-hyphens>.md` (today's date).
2. **The file** — frontmatter and body, in the format of `proposals/README.md`:

   ```markdown
   ---
   kind: element-suggestion
   schema_version: <version from Phase 2>
   category_id: <category>
   proposed_id: <proposed_id>
   title_en: <title>
   description_en: <description, one line>
   closest_existing: [<id>, <id>]
   system_class: <generalized system class>
   submitted_via: dtpr-suggest-element/<plugin version>
   ---

   ## Why DTPR needs this

   ## Where it came up

   ## Why the closest elements fall short
   ```

3. **The PR title** — `Suggest element: <title_en> (<category_id>)`.
4. **The PR body** — written for a public reader, because it becomes the Discussion: what concept is missing, the kind of system it came up in, why the closest elements fall short, and that the proposal file is in the PR. Nothing that is not in the file.
5. **Where it goes** — a public pull request on `Helpful-Places/dtpr`, from the person's GitHub account, with a public Discussion opened from it.

Then ask, in so many words, whether to open it. Change and re-show on any edit; open only on a yes to the version shown.

### Phase 6 — Submit

Use the first route the host supports. Probe with a harmless call (`gh auth status`); never guess.

**With `gh`, signed in** (Claude Code, a terminal):

1. `gh api user --jq .login` — the person's GitHub login.
2. `gh api repos/Helpful-Places/dtpr --jq .permissions.push` — `true` means the branch can go on the repository itself; otherwise fork: `gh repo fork Helpful-Places/dtpr --clone=false`, then `gh repo sync <login>/dtpr --branch main` so the fork's `main` is current.
3. Create the branch `suggest-element/<proposed-id-with-hyphens>` at the current `main` of the target repository (the fork, or `Helpful-Places/dtpr`): read the sha with `gh api repos/<owner>/dtpr/git/ref/heads/main --jq .object.sha`, then `gh api repos/<owner>/dtpr/git/refs -f ref=refs/heads/<branch> -f sha=<sha>`.
4. Add the file without cloning: `gh api -X PUT repos/<owner>/dtpr/contents/<path> -f message="Suggest element: <title_en>" -f branch=<branch> -f content=<the file, base64>`.
5. `gh pr create --repo Helpful-Places/dtpr --base main --head <head> --title "<title>" --body-file <a file holding the body>`, where `<head>` is `<branch>` alone when the branch is on `Helpful-Places/dtpr` itself, and `<login>:<branch>` when it is on the person's fork.

If a step fails (no permission to fork, a branch that exists, a network error), stop, say what failed in plain words, and offer the route below. Do not retry with variations.

**Without `gh`** (Claude.ai, Cowork, or `gh` not signed in): give the person a link that opens GitHub's new-file page with the file filled in:

`https://github.com/Helpful-Places/dtpr/new/main/proposals/elements?filename=<file name>&value=<the file, URL-encoded>`

GitHub forks the repository for them if they cannot write to it. On that page they choose "Propose new file", then "Create pull request", and paste the title and body you showed. Give them the title and body ready to copy. If the link is too long for their browser, give the file to paste instead.

### Phase 7 — Report

Give the PR's URL (or, on the link route, what they will see once they submit), and say what happens next: a maintainer reviews it in the open, merging it adds it to the backlog of suggestions, and it may land in a later schema version under a different id or wording. Until it does, a datachain that needs it cannot be published; it can still be drafted and validated with the opt-in `suggested_elements` form.

## Tool reference

| Phase | Tool | Purpose | Kind |
| --- | --- | --- | --- |
| 2 | `list_schema_versions` | The version to suggest against. | MCP |
| 2 | `get_schema` | Categories and the datachain-type. | MCP |
| 2 | `list_elements` | Search the category and the version for an element that already covers the concept. | MCP |
| 2 | `get_elements` | Read the closest candidates in full. | MCP |
| 2 | `get_element` | Point read of one candidate. | MCP |
| 2, 6 | `gh` | Check open suggestions; fork, branch, add the file, open the PR. Optional; without it the link route applies. | Host (optional) |

MCP tool parameter shapes are documented on the MCP itself — see `https://dtpr.io/docs/developers/mcp-server/tools/` for each tool's schema.

## Non-goals

- Editing the schema. A suggestion becomes an element when a maintainer adds it to a schema version, with every locale and a symbol; that is `dtpr-studio` work.
- Suggesting categories, edits to existing elements, retirements, or locales. Point the person to a Discussion on the repository.
- Publishing anything else. This skill opens one PR with one file.
