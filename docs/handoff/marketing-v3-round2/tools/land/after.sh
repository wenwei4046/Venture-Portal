#!/bin/bash
# after.sh <commit> <outdir> name=/path[@js] … — waits for production to have the commit (10 minutes at most), then looks at it
C=$1; shift; O=$1; shift
cd "/c/Users/wenwe/Venture Portal"
for i in $(seq 1 40); do s=$(gh api "repos/wenwei4046/Venture-Portal/commits/$C/status" --jq '.state' 2>/dev/null); [ "$s" = success ] && break; [ "$s" = failure ] || [ "$s" = error ] && { echo "DEPLOYMENT $s of $C"; exit 1; }; sleep 15; done
echo "deployment: $s"; [ "$s" = success ] || exit 1
sleep 5; cd "/c/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad" && VP_PW="$VP_PW" node land/prod-check.mjs "$O" "$@"
