#!/bin/bash
# again.sh — my own stand-in, stopped and started (its pid is kept in stand.pid)
cd "$(dirname "$0")"
[ -f stand.pid ] && kill "$(cat stand.pid)" 2>/dev/null
sleep 0.5
nohup node stand.mjs 8165 > stand.log 2>&1 &
echo $! > stand.pid
sleep 2.5; cat stand.log
