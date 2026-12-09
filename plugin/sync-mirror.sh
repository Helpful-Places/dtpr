#!/usr/bin/env bash
# Copy plugin/dtpr, as it is on origin/main, to the private mirror
# (Helpful-Places/dtpr-plugin), which Claude Teams and Enterprise install from.
#
#   pnpm sync:plugin             sync the mirror
#   pnpm sync:plugin --dry-run   say what would be pushed, and push nothing
#
# The mirror gets one new commit on top of its own head, holding exactly the
# tree of plugin/dtpr. That is always a fast-forward, so it never needs a
# force push. It replaced `git subtree push`, which the mirror rejects: this
# repository squash-merges, so main's history for plugin/dtpr does not descend
# from commits the mirror already has.
#
# It refuses to run if the mirror holds content main never had (someone
# committed in the mirror directly): nothing there is overwritten silently.
set -euo pipefail

MIRROR_URL="${DTPR_PLUGIN_MIRROR:-https://github.com/Helpful-Places/dtpr-plugin.git}"
SOURCE_REF="${DTPR_PLUGIN_SOURCE:-origin/main}"
PREFIX="plugin/dtpr"
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

cd "$(git rev-parse --show-toplevel)"

# Sync what is merged, whatever is checked out here.
if [ "$SOURCE_REF" = "origin/main" ]; then
  git fetch --quiet origin main
fi
source_commit="$(git rev-parse --verify "${SOURCE_REF}^{commit}")"
source_tree="$(git rev-parse --verify "${source_commit}:${PREFIX}")"
version="$(git show "${source_commit}:${PREFIX}/.claude-plugin/plugin.json" | sed -n 's/.*"version": *"\([^"]*\)".*/\1/p')"

git fetch --quiet "$MIRROR_URL" main
mirror_head="$(git rev-parse --verify FETCH_HEAD)"
mirror_tree="$(git rev-parse --verify "${mirror_head}^{tree}")"

if [ "$mirror_tree" = "$source_tree" ]; then
  echo "The mirror already holds ${PREFIX} as of ${source_commit:0:8} (plugin ${version}). Nothing to do."
  exit 0
fi

# The check below reads the whole history of plugin/dtpr. A shallow clone does
# not have it, and would take a mirror that is merely old for one that was edited.
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  echo "Stopped: this is a shallow clone, so the mirror's content cannot be checked against main's history." >&2
  echo "Run \`git fetch --unshallow origin\` and try again. Nothing was pushed." >&2
  exit 1
fi

# The mirror's content must be some earlier state of plugin/dtpr on the
# source's history. If it is not, it was edited there, and stops being a mirror.
known=0
while read -r commit; do
  if [ "$(git rev-parse --quiet --verify "${commit}:${PREFIX}" || true)" = "$mirror_tree" ]; then
    known=1
    break
  fi
done < <(git log --format=%H "$source_commit" -- "$PREFIX")

if [ "$known" -ne 1 ]; then
  echo "Stopped: the mirror (${mirror_head:0:8}) holds content that was never in ${PREFIX} on ${SOURCE_REF}." >&2
  echo "Someone committed in the mirror directly. Bring that change into this repository first," >&2
  echo "or reset the mirror by hand. Nothing was pushed." >&2
  exit 1
fi

new_commit="$(git commit-tree "$source_tree" -p "$mirror_head" \
  -m "Sync plugin/dtpr from Helpful-Places/dtpr@${source_commit:0:8} (plugin ${version})")"

echo "Mirror:  ${mirror_head:0:8}"
echo "Source:  ${SOURCE_REF} ${source_commit:0:8}, plugin ${version}"
git diff --stat "$mirror_head" "$new_commit" | tail -n 1

if [ "$DRY_RUN" -eq 1 ]; then
  echo "Dry run: nothing pushed."
  exit 0
fi

git push "$MIRROR_URL" "${new_commit}:refs/heads/main"
echo "Pushed ${new_commit:0:8} to the mirror."
