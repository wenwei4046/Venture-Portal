#!/bin/bash
# pulse.sh [minutes] — the active builders (land/active.txt: "<agent id> <name>") and how long each has been silent; with minutes: only those silent longer
D=/c/Users/wenwe/.claude/projects/C--Users-wenwe-Venture-Portal/64d1078b-fc08-4db7-8b45-bedfec164d1a/subagents
L=/c/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/land/active.txt
now=$(date -u +%s)
while read -r id name; do
  [ -z "$id" ] && continue
  t=$(tail -n 1 "$D/agent-$id.jsonl" 2>/dev/null | grep -o '"timestamp":"[^"]*"' | tail -1 | cut -d'"' -f4)
  [ -z "$t" ] && { echo "$name: no log"; continue; }
  m=$(( (now - $(date -u -d "$t" +%s)) / 60 ))
  if [ -z "$1" ]; then echo "$name: $m min ago"; elif [ "$m" -ge "$1" ]; then echo "SILENT $m min: $name ($id)"; fi
done < "$L"
