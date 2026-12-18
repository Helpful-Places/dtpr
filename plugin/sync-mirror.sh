#!/usr/bin/env bash
# Copy both plugins, as they are on origin/main, to the private mirror
# (Helpful-Places/dtpr-plugin), which organizations on Claude Team and
# Enterprise sync from: claude.ai only syncs a marketplace from a private or
# internal repository, and this one is public.
#
#   pnpm sync:plugin             sync the mirror
#   pnpm sync:plugin --dry-run   say what would be pushed, and push nothing
#
# The mirror holds the same paths as this repository, so the root
# .claude-plugin/marketplace.json works there unchanged:
#
#   .claude-plugin/marketplace.json   the catalog, listing dtpr and dtpr-studio
#   plugin/dtpr/                      the dtpr plugin
#   plugin/dtpr-studio/               the dtpr-studio plugin
#   LICENSE
#   README.md                         from plugin/mirror-README.md
#
# The mirror gets one new commit on top of its own head, holding exactly that
# tree. That is always a fast-forward, so it never needs a force push. It
# replaced `git subtree push`, which the mirror rejects: this repository
# squash-merges, so main's history does not descend from commits the mirror
# already has.
#
# It refuses to run if the mirror holds content main never had (someone
# committed in the mirror directly): nothing there is overwritten silently.
set -euo pipefail

MIRROR_URL="${DTPR_PLUGIN_MIRROR:-https://github.com/Helpful-Places/dtpr-plugin.git}"
SOURCE_REF="${DTPR_PLUGIN_SOURCE:-origin/main}"
# Directories copied to the mirror at the same path.
DIRS=(.claude-plugin plugin/dtpr plugin/dtpr-studio)
# Files copied to the mirror, as "source:destination".
FILES=(LICENSE:LICENSE plugin/mirror-README.md:README.md)
# Until the mirror held both plugins, it held plugin/dtpr alone, at its root.
LEGACY_PREFIX="plugin/dtpr"
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

cd "$(git rev-parse --show-toplevel)"

# Sync what is merged, whatever is checked out here.
if [ "$SOURCE_REF" = "origin/main" ]; then
  git fetch --quiet origin main
fi
source_commit="$(git rev-parse --verify "${SOURCE_REF}^{commit}")"

scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT

# Print the id of the object at a path in a commit, if it is of the given type
# (tree or blob). `<commit>:<path>^{tree}` cannot do this: the suffix is read
# as part of the path.
object_at() {
  local id
  id="$(git rev-parse --quiet --verify "${1}:${2}")" || return 1
  [ "$(git cat-file -t "$id")" = "$3" ] || return 1
  echo "$id"
}

# Print the id of the tree the mirror should hold for a commit. Paths the
# commit does not have are left out, so it also works on older commits.
mirror_tree_for() {
  local commit="$1" index="$scratch/index" dir file id
  rm -f "$index"
  GIT_INDEX_FILE="$index" git read-tree --empty
  for dir in "${DIRS[@]}"; do
    if id="$(object_at "$commit" "$dir" tree)"; then
      GIT_INDEX_FILE="$index" git read-tree --prefix="${dir}/" "$id"
    fi
  done
  for file in "${FILES[@]}"; do
    if id="$(object_at "$commit" "${file%%:*}" blob)"; then
      GIT_INDEX_FILE="$index" git update-index --add --cacheinfo "100644,${id},${file#*:}"
    fi
  done
  GIT_INDEX_FILE="$index" git write-tree
}

plugin_version() {
  git show "${source_commit}:plugin/$1/.claude-plugin/plugin.json" |
    sed -n 's/.*"version": *"\([^"]*\)".*/\1/p'
}

# The mirror only works if every path it needs is there.
for dir in "${DIRS[@]}"; do
  object_at "$source_commit" "$dir" tree >/dev/null || {
    echo "Stopped: ${SOURCE_REF} has no ${dir}/. Nothing was pushed." >&2
    exit 1
  }
done
for file in "${FILES[@]}"; do
  object_at "$source_commit" "${file%%:*}" blob >/dev/null || {
    echo "Stopped: ${SOURCE_REF} has no ${file%%:*}. Nothing was pushed." >&2
    exit 1
  }
done

source_tree="$(mirror_tree_for "$source_commit")"
versions="dtpr $(plugin_version dtpr), dtpr-studio $(plugin_version dtpr-studio)"

git fetch --quiet "$MIRROR_URL" main
mirror_head="$(git rev-parse --verify FETCH_HEAD)"
mirror_tree="$(git rev-parse --verify "${mirror_head}^{tree}")"

if [ "$mirror_tree" = "$source_tree" ]; then
  echo "The mirror already holds the plugins as of ${source_commit:0:8} (${versions}). Nothing to do."
  exit 0
fi

# The check below reads the whole history of the plugins. A shallow clone does
# not have it, and would take a mirror that is merely old for one that was edited.
if [ "$(git rev-parse --is-shallow-repository)" = "true" ]; then
  echo "Stopped: this is a shallow clone, so the mirror's content cannot be checked against main's history." >&2
  echo "Run \`git fetch --unshallow origin\` and try again. Nothing was pushed." >&2
  exit 1
fi

# The mirror's content must be some earlier state of what this script pushes,
# or of plugin/dtpr alone (the layout before the mirror held both plugins). If
# it is neither, it was edited there, and stops being a mirror.
known=0
while read -r commit; do
  if [ "$(git rev-parse --quiet --verify "${commit}:${LEGACY_PREFIX}" || true)" = "$mirror_tree" ] ||
    [ "$(mirror_tree_for "$commit")" = "$mirror_tree" ]; then
    known=1
    break
  fi
done < <(git log --format=%H "$source_commit" -- "${DIRS[@]}" "${FILES[@]%%:*}")

if [ "$known" -ne 1 ]; then
  echo "Stopped: the mirror (${mirror_head:0:8}) holds content that was never on ${SOURCE_REF}." >&2
  echo "Someone committed in the mirror directly. Bring that change into this repository first," >&2
  echo "or reset the mirror by hand. Nothing was pushed." >&2
  exit 1
fi

new_commit="$(git commit-tree "$source_tree" -p "$mirror_head" \
  -m "Sync plugins from Helpful-Places/dtpr@${source_commit:0:8} (${versions})")"

echo "Mirror:  ${mirror_head:0:8}"
echo "Source:  ${SOURCE_REF} ${source_commit:0:8}, ${versions}"
git diff --stat "$mirror_head" "$new_commit" | tail -n 1

if [ "$DRY_RUN" -eq 1 ]; then
  echo "Dry run: nothing pushed."
  exit 0
fi

git push "$MIRROR_URL" "${new_commit}:refs/heads/main"
echo "Pushed ${new_commit:0:8} to the mirror."
