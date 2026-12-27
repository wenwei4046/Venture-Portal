#!/bin/bash
# One PR landed, each step only when the one before it held:  go.sh <pr> <branch> <migration.sql> [--rows=…] [--anon=…]
# Run from the integration worktree, standing on land/<x> = the PR's own tip (main in it).
set -o pipefail
S=/c/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad
pr=$1; branch=$2; mig=$3; shift 3
version=$(basename "$mig" | cut -c1-14)
say() { grep -v -i -E 'deprec|trace-dep'; }
git fetch -q origin
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/$branch)" ] || { echo "STOP: this is not the PR's tip"; exit 1; }
git merge-base --is-ancestor origin/main HEAD || { echo "STOP: main is not in it"; exit 1; }
[ -z "$(git status --short)" ] || { echo "STOP: not clean"; git status --short | head; exit 1; }
for try in 1 2 3; do
  LAND=yes timeout 100 node $S/land/land.mjs "$mig" --apply "$@" 2>&1 | say
  n=$(timeout 60 node $S/kit/prod-rows.mjs "select count(*)::int as n from supabase_migrations.schema_migrations where version = '$version'" 2>/dev/null | grep -oE '"n":[0-9]+' | head -1 | cut -d: -f2)
  echo "record on production: ${n:-not read}"
  [ "$n" = "1" ] && break
  sleep 4
done
[ "$n" = "1" ] || { echo "STOP: the migration is not on production — nothing merged"; exit 1; }
gh pr merge "$pr" --squash 2>&1 | tail -2
state=$(gh pr view "$pr" --json state,mergeCommit --jq '.state+" "+.mergeCommit.oid[0:9]')
echo "$state"
case "$state" in MERGED*) git push -q origin --delete "$branch" 2>&1 | tail -1 ;; *) echo "STOP: applied, NOT merged"; exit 1 ;; esac
timeout 60 node $S/land/md5.mjs "$version" 2>&1 | say | tail -6
