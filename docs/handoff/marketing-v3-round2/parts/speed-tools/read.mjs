// node read.mjs <name> — a run, step by step: what was asked of the app and of the stand-in.
import fs from 'node:fs'
import { tally } from './lib.mjs'
const r = JSON.parse(fs.readFileSync(process.argv[2] + '.json', 'utf8'))
const PERM = new Set(['current_permissions', 'current_actions', 'current_sensitive_fields', 'current_tabs', 'my_sub_department_reach', 'users', 'departments'])
const by = (l, f) => l.reduce((m, x) => { const k = f(x); (m[k] ??= []).push(x); return m }, {})
const order = ['open', ...r.steps.map(s => s.what)]
const seen = new Set()
for (const s of order) {
  if (seen.has(s)) continue
  seen.add(s)
  const n = r.notes.filter(x => x.step === s), d = r.reads.filter(x => x.step === s)
  if (!n.length && !d.length) continue
  const a = by(n, x => x.why)
  const rsc = n.filter(x => !['write', 'document'].includes(x.kind)).length
  const perm = d.filter(x => PERM.has(x.what)).length
  console.log(`${s.padEnd(30)} _rsc ${String(rsc).padStart(3)}  ${Object.entries(a).map(([k, l]) => `${k} ${l.length}`).join(', ')}`)
  const pages = n.filter(x => ['page', 'write', 'document'].includes(x.kind)).map(x => `${x.why}:${x.path}`)
  if (pages.length) console.log(' '.repeat(33) + pages.join('  '))
  console.log(' '.repeat(33) + `reads ${d.length}: of permissions ${perm} | server ${JSON.stringify(tally(d.filter(x => x.by === 'server' && !PERM.has(x.what)).map(x => x.what)))} | browser ${JSON.stringify(tally(d.filter(x => x.by === 'browser').map(x => x.what)))}`)
}
