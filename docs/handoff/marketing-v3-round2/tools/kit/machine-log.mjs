// Writes one line about production's database machine every 30 s into land/machine.csv: node --env-file=.env.local machine-log.mjs [hours]
// Read only (Supabase's own metrics page). A line that could not be read says how long it waited.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, hours = Number(process.argv[2] ?? 6)
if (!url || !key) throw new Error('run with --env-file=.env.local')
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'land', 'machine.csv')
if (!fs.existsSync(out)) fs.writeFileSync(out, 'kl,available_mb,swap_used_mb,load1,backends,cpu_busy_pct,iowait_pct,steal_pct,swapped_out_mb,swapped_in_mb,major_faults,read_mb,answered_ms\n')
const auth = 'Basic ' + Buffer.from(`service_role:${key}`).toString('base64')
let prev = null
const end = Date.now() + hours * 3600e3
while (Date.now() < end) {
  const t0 = Date.now(), kl = new Date(t0 + 8 * 3600e3).toISOString().slice(5, 19).replace('T', ' ')
  try {
    const res = await fetch(`${url}/customer/v1/privileged/metrics`, { headers: { authorization: auth }, signal: AbortSignal.timeout(120000) })
    const text = await res.text(), ms = Date.now() - t0
    if (!res.ok) { fs.appendFileSync(out, `${kl},,,,,,,,,,,,${ms} status ${res.status}\n`) }
    else {
      const get = (n, tag = '') => { let s = 0, any = false; for (const l of text.split('\n')) if (l.startsWith(n) && (l[n.length] === '{' || l[n.length] === ' ') && l.includes(tag)) { s += Number(l.slice(l.lastIndexOf(' ') + 1)); any = true } return any ? s : NaN }
      const cpu = Object.fromEntries(['user', 'system', 'iowait', 'steal', 'idle', 'nice', 'irq', 'softirq'].map(m => [m, get('node_cpu_seconds_total', `mode="${m}"`) || 0]))
      const now = { cpu, all: Object.values(cpu).reduce((a, b) => a + b, 0), out: get('node_vmstat_pswpout'), in: get('node_vmstat_pswpin'), mf: get('node_vmstat_pgmajfault'), rd: get('node_disk_read_bytes_total') }
      const d = prev && now.all - prev.all, pct = m => d ? ((now.cpu[m] - prev.cpu[m]) / d * 100).toFixed(1) : ''
      fs.appendFileSync(out, [kl, Math.round(get('node_memory_MemAvailable_bytes') / 1048576), Math.round((get('node_memory_SwapTotal_bytes') - get('node_memory_SwapFree_bytes')) / 1048576), get('node_load1'), get('pg_stat_database_num_backends'),
        d ? (100 - pct('idle') - pct('iowait')).toFixed(1) : '', pct('iowait'), pct('steal'), prev ? ((now.out - prev.out) * 4 / 1024).toFixed(1) : '', prev ? ((now.in - prev.in) * 4 / 1024).toFixed(1) : '', prev ? now.mf - prev.mf : '', prev ? ((now.rd - prev.rd) / 1048576).toFixed(0) : '', ms].join(',') + '\n')
      prev = now
    }
  } catch (e) { fs.appendFileSync(out, `${kl},,,,,,,,,,,,${Date.now() - t0} ${String(e.name ?? e).slice(0, 40)}\n`) }
  await new Promise(r => setTimeout(r, Math.max(1000, 30000 - (Date.now() - t0))))
}
