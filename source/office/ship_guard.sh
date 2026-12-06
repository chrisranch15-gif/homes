#!/bin/bash
# Stale-checkout guard for ship.sh (audit A14): only ship what is merged on main, from a clean checkout.
# Refuses (exit 1) unless: the working tree is clean apart from the files ship.sh regenerates, and
# HEAD equals origin/main after a fetch, and the checkout is not the session clone on a side branch.
# Escape hatch: SHIP_ALLOW_STALE=1 prints a loud warning and carries on.
# Usage: bash source/office/ship_guard.sh <homes checkout>   (tested by source/checks/test_ship_guard.py)
HOMES=${1:?usage: ship_guard.sh <homes checkout>}
SESSION_CLONE=${SHIP_GUARD_SESSION_CLONE:-/home/user/homes}   # long-lived clone that is often on a stale branch
# Files ship.sh itself rewrites (git status is content-based, so a touched-but-unchanged file never shows)
REGEN='^(office/index\.html|office/thumb\.jpg|marketing/.*|photos/og-[^/]*\.jpg|source/app/src/assets\.js|source/office/(sites|pending|social)\.json)$'
problems=()
cd "$HOMES" 2>/dev/null && git rev-parse --git-dir >/dev/null 2>&1 || { echo "NOT SHIPPING: $HOMES is not a git checkout"; exit 1; }
dirty=$(git status --porcelain --untracked-files=all | cut -c4- | sed 's/^.* -> //; s/^"//; s/"$//' | grep -vE "$REGEN")
[ -n "$dirty" ] && problems+=("uncommitted changes (commit and merge them first):"$'\n'"$(echo "$dirty" | head -10 | sed 's/^/      /')")
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$(cd "$SESSION_CLONE" 2>/dev/null && pwd -P)" = "$(pwd -P)" ] && [ "$branch" != main ] && problems+=("$SESSION_CLONE is on branch '$branch', not main")
if git fetch -q origin main 2>/dev/null; then
  head=$(git rev-parse HEAD); want=$(git rev-parse origin/main)
  [ "$head" != "$want" ] && problems+=("HEAD ${head:0:7} is not origin/main ${want:0:7} (git checkout main && git pull, or ship from a fresh worktree of origin/main)")
else problems+=("could not fetch origin main to confirm this is the merged code"); fi
[ ${#problems[@]} -eq 0 ] && exit 0
if [ "$SHIP_ALLOW_STALE" = 1 ]; then
  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
  echo "!! WARNING: SHIP_ALLOW_STALE=1 - shipping code that is NOT merged main:"
  printf '!!   - %s\n' "${problems[@]}"
  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"
  exit 0
fi
echo "NOT SHIPPING: this checkout is not the merged code on main."
printf '  - %s\n' "${problems[@]}"
echo "Nothing was built. To override on purpose (and say why in the ship notes): SHIP_ALLOW_STALE=1 bash source/office/ship.sh"
exit 1
