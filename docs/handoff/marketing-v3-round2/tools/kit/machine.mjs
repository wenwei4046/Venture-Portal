// The database machine of production, read only: memory, swap, load, disk — from Supabase's own metrics page.
// node --env-file=.env.local <this> [all]   (run from a worktree with .env.local; the key is read from env and never printed)
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error('run with --env-file=.env.local')
const res = await fetch(`${url}/customer/v1/privileged/metrics`, { headers: { authorization: 'Basic ' + Buffer.from(`service_role:${key}`).toString('base64') } })
if (!res.ok) { console.log('the metrics page answered', res.status); process.exit(1) }
const text = await res.text()
const rows = text.split('\n').filter(l => l && !l.startsWith('#')).map(l => { const m = /^([a-zA-Z_:][\w:]*)(\{[^}]*\})?\s+(\S+)/.exec(l); return m && { name: m[1], tags: m[2] ?? '', v: Number(m[3]) } }).filter(Boolean)
const one = (n, tag = '') => rows.find(r => r.name === n && r.tags.includes(tag))?.v
const sum = (n, tag = '') => rows.filter(r => r.name === n && r.tags.includes(tag)).reduce((a, r) => a + r.v, 0)
const mb = v => v == null ? '–' : Math.round(v / 1048576) + ' MB'
console.log(new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 19), 'KL')
console.log('memory   ', mb(one('node_memory_MemTotal_bytes')), '· available', mb(one('node_memory_MemAvailable_bytes')), '· free', mb(one('node_memory_MemFree_bytes')), '· page cache', mb(one('node_memory_Cached_bytes')), '· anonymous', mb(one('node_memory_AnonPages_bytes')), '· shared', mb(one('node_memory_Shmem_bytes')))
console.log('swap     ', mb(one('node_memory_SwapTotal_bytes')), '· free', mb(one('node_memory_SwapFree_bytes')), '· pages in', one('node_vmstat_pswpin'), '· pages out', one('node_vmstat_pswpout'), '· major faults', one('node_vmstat_pgmajfault'), '· oom kills', one('node_vmstat_oom_kill'))
console.log('load     ', one('node_load1'), one('node_load5'), one('node_load15'))
console.log('cpu s    ', ['user', 'system', 'iowait', 'steal', 'idle'].map(m => m + ' ' + Math.round(sum('node_cpu_seconds_total', `mode="${m}"`))).join(' · '))
console.log('up since ', new Date((one('node_boot_time_seconds') ?? 0) * 1000 + 8 * 3600e3).toISOString().slice(0, 19), 'KL')
if (process.argv[2] === 'all') for (const r of rows) if (/pressure|psi|disk_io_time|disk_read|disk_written|pgbouncer_pools|pg_stat_database_num|connections|max_conn|supavisor/i.test(r.name)) console.log(r.name, r.tags.slice(0, 140), r.v)
