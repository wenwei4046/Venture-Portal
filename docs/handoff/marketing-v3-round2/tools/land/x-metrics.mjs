// The database machine's own figures (Supabase's metrics page), with the key read from the worktree's env and never printed.
import fs from 'node:fs'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).map(l => /^([A-Z0-9_]+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2].replace(/^"|"$/g, '')]))
const r = await fetch(env.NEXT_PUBLIC_SUPABASE_URL + '/customer/v1/privileged/metrics', { headers: { Authorization: 'Basic ' + Buffer.from('service_role:' + env.SUPABASE_SERVICE_ROLE_KEY).toString('base64') } })
console.log('status', r.status)
const t = await r.text(), gb = v => (v / 1073741824).toFixed(2) + ' GB'
const one = name => { const m = new RegExp(`^${name}(?:\\{[^}]*\\})? ([0-9.e+-]+)$`, 'm').exec(t); return m ? +m[1] : null }
for (const n of ['node_memory_MemTotal_bytes', 'node_memory_MemAvailable_bytes', 'node_memory_MemFree_bytes', 'node_memory_Cached_bytes', 'node_memory_SwapTotal_bytes', 'node_memory_SwapFree_bytes', 'node_memory_AnonPages_bytes', 'node_memory_Committed_AS_bytes']) { const v = one(n); console.log(n, v === null ? '–' : gb(v)) }
for (const n of ['node_boot_time_seconds', 'pg_postmaster_start_time_seconds', 'process_start_time_seconds']) { const v = one(n); console.log(n, v === null ? '–' : new Date(v * 1000).toISOString()) }
for (const n of ['node_vmstat_oom_kill', 'node_load1', 'node_load5', 'node_vmstat_pgmajfault', 'node_vmstat_pswpin', 'node_vmstat_pswpout']) console.log(n, one(n))
console.log(t.split('\n').filter(l => /^node_cpu_seconds_total\{.*mode="(steal|iowait|idle|user|system)"/.test(l)).slice(0, 12).join('\n'))
