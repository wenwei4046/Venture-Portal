#!/bin/bash
# advance.sh <worktree> <branch> <the commit of the part before, as this branch holds it> — main has gained that part, squashed: it is brought in without
# changing one byte of the tree CI was green on. Holds only where main's tree IS that commit's: then nothing of anybody else's can be lost.
wt=$1; branch=$2; pred=$3
g() { git -C "$wt" "$@"; }
g fetch -q origin
[ -z "$(g status --short)" ] || { echo "STOP: not clean"; exit 1; }
g merge-base --is-ancestor "$pred" HEAD || { echo "STOP: $pred is not in this branch"; exit 1; }
g diff --quiet "$pred" origin/main || { echo "STOP: main holds more than $pred:"; g diff --stat "$pred" origin/main | tail -5; exit 1; }
t=$(g rev-parse HEAD^{tree}); tip=$(g rev-parse HEAD)
c=$(g commit-tree "$t" -p HEAD -p origin/main -m "Merge origin/main: the part before this one is live, squashed; the tree is the one tested

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>") || exit 1
g merge -q --ff-only "$c" && g push -q origin "HEAD:$branch"
echo "tested $(g rev-parse --short $tip) -> $(g rev-parse --short HEAD), differs: $(g diff --stat $tip HEAD | wc -l)"
