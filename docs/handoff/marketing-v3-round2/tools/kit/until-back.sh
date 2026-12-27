#!/bin/bash
# Waits until production's database answers again (a light read through the API that needs the database), at most ~55 minutes
cd "/c/Users/wenwe/Venture Portal/.claude/worktrees/marketing-view-v2" || exit 1
for i in $(seq 1 110); do
  said=$(node --env-file=.env.local -e "
    const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;
    fetch(u+'/rest/v1/pos_feed_state?select=feed&limit=1',{headers:{apikey:k},signal:AbortSignal.timeout(20000)}).then(r=>{console.log(r.status)}).catch(e=>{console.log('none')})" 2>/dev/null | tail -1)
  if [ "$said" = "200" ]; then node -e "console.log('BACK at '+new Date(Date.now()+8*3600e3).toISOString().slice(11,19)+' KL')"; exit 0; fi
  sleep 10
done
echo "still down (last answer: $said)"
