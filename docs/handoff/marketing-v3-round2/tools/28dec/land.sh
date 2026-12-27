#!/bin/bash
# land.sh <worktree> <pr> <branch> <tested commit> <subject> <body file> [migration.sql …] [-- --rows=… ]
# One PR landed, each step only when the one before it held. The tree is the one CI was green on; one question to production at a time.
set -o pipefail
S=C:/Users/User/AppData/Local/Temp/claude/s/255808217233/scratchpad
R=wenwei4046/Venture-Portal
wt=$1; pr=$2; branch=$3; tested=$4; subject=$5; body=$6; shift 6
migs=(); while [ $# -gt 0 ] && [ "$1" != "--" ]; do migs+=("$1"); shift; done; [ "$1" = "--" ] && shift
say() { grep -v -i -E 'deprec|trace-dep|Initialising'; }
g() { git -C "$wt" "$@"; }
g fetch -q origin
[ "$(g rev-parse HEAD)" = "$(g rev-parse origin/$branch)" ] || { echo "STOP: this is not the PR's tip"; exit 1; }
g merge-base --is-ancestor origin/main HEAD || { echo "STOP: main is not in it"; exit 1; }
node $S/w/suites.mjs "$wt" | grep -q "not there: none" || { echo "STOP: the list of SQL checks names files that are not there"; exit 1; }
[ -z "$(g status --short)" ] || { echo "STOP: not clean"; g status --short | head; exit 1; }
g diff --quiet "$tested" HEAD || { echo "STOP: not the tree CI was green on"; exit 1; }
red=$(gh pr checks "$pr" -R $R 2>/dev/null | cut -f1,2 | grep -E "fail" ); [ -z "$red" ] || { echo "STOP: red: $red"; exit 1; }
for i in 1 2 3 4 5 6; do m=$(gh pr view "$pr" -R $R --json mergeable,mergeStateStatus -q '.mergeable+" "+.mergeStateStatus'); case "$m" in UNKNOWN*) sleep 3 ;; *) break ;; esac; done
echo "PR #$pr: $m"; case "$m" in MERGEABLE\ BLOCKED|CONFLICTING*|UNKNOWN*) echo "STOP: it cannot be merged now, so nothing is applied"; exit 1 ;; esac
for mig in "${migs[@]}"; do
  version=$(basename "$mig" | cut -c1-14)
  (cd "$wt" && LAND=yes timeout 100 node $S/old/land/land.mjs "$mig" --apply "$@" 2>&1 | say)
  n=$(cd "$wt" && timeout 60 node $S/old/kit/prod-rows.mjs "select count(*)::int as n from supabase_migrations.schema_migrations where version = '$version'" 2>/dev/null | grep -oE '"n":[0-9]+' | head -1 | cut -d: -f2)
  echo "record of $version on production: ${n:-not read}"
  [ "$n" = "1" ] || { echo "STOP: the migration is not on production, nothing merged"; exit 1; }
done
gh pr merge "$pr" -R $R --squash --subject "$subject" --body-file "$body" 2>&1 | tail -2
state=$(gh pr view "$pr" -R $R --json state,mergeCommit --jq '.state+" "+.mergeCommit.oid[0:9]'); echo "$state"
case "$state" in MERGED*) git -C "$wt" push -q origin --delete "$branch" 2>&1 | tail -1 ;; *) echo "STOP: applied, NOT merged"; exit 1 ;; esac
for mig in "${migs[@]}"; do (cd "$wt" && timeout 90 node $S/old/land/md5.mjs "$(basename "$mig" | cut -c1-14)" 2>&1 | say | tail -4); done
