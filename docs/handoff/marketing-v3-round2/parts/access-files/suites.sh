cd "C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/tests/member-sql"
for f in accept-start bill-import calendar-v2 campaign-records claim comments home library-folders minutes-v3 my-space new-task performance-for-all performance product-stories sold-lines tracking; do
  s=$(date +%s)
  out=$(timeout 280 node validate-marketing-$f.mjs 2>&1); c=$?
  echo "$f exit=$c $(( $(date +%s) - s ))s :: $(echo "$out" | tail -1 | cut -c1-200)"
done
echo DONE
