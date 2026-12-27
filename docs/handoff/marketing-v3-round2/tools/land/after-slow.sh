#!/bin/bash
# after-slow.sh <commit> <outdir> name=path[@js] … — waits for production to have the commit (9 minutes at most), then looks at it one page at a time, at 1440 and 390
C=$1; shift; O=$1; shift
cd "/c/Users/wenwe/Venture Portal"
for i in $(seq 1 36); do s=$(gh api "repos/wenwei4046/Venture-Portal/commits/$C/status" --jq '.state' 2>/dev/null); [ "$s" = success ] && break; { [ "$s" = failure ] || [ "$s" = error ]; } && { echo "DEPLOYMENT $s"; exit 1; }; sleep 15; done
echo "deployment: $s"; [ "$s" = success ] || exit 1
sleep 5; cd /c/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad && VP_W=1440,390 VP_PW="$VP_PW" timeout 280 node land/prod-slow.mjs "$O" "$@"
