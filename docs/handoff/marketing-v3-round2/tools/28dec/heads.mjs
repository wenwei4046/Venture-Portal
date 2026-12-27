// node heads.mjs <worktree> <migration.sql> … — the md5 a migration's head names for each live function it starts from, held against production (one question).
// A function an earlier one of these files changes is that file's to leave right: said, not compared.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
const [root, ...files] = process.argv.slice(2)
const want = [], before = new Set()
for (const f of files) {
  const t = fs.readFileSync(`${root}/supabase/migrations/${f}`, 'utf8')
  const head = t.slice(0, t.indexOf('BEGIN;'))
  const here = [...head.matchAll(/\b((?:mkt|payment|report|crm|pos)_\w+)(?:\([^)]*\))?\s+([0-9a-f]{32}|[0-9a-f]{8})\b/g)].map(m => ({ f, fn: m[1], md5: m[2] }))
  for (const x of here) want.push({ ...x, later: before.has(x.fn) })
  for (const m of t.matchAll(/swap_check\(\s*'public\.(\w+)/g)) before.add(m[1])
}
const names = [...new Set(want.map(x => x.fn))]
const q = path.join(os.tmpdir(), `heads-${process.pid}.sql`)
fs.writeFileSync(q, `select p.proname as fn, md5(replace(p.prosrc, chr(13), '')) as md5 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (${names.map(n => `'${n}'`).join(',')})`)
const said = execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', '-f', `"${q}"`], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 })
fs.rmSync(q)
const live = new Map()
for (const r of JSON.parse(said.slice(said.indexOf('{'))).rows) live.set(r.fn, [...(live.get(r.fn) ?? []), r.md5])
const off = want.filter(x => !x.later && !(live.get(x.fn) ?? []).some(m => m.startsWith(x.md5)))
console.log(`${want.filter(x => !x.later).length} compared, ${want.filter(x => x.later).length} changed by an earlier file of these; not as the head says: ${off.map(x => `${x.fn} head ${x.md5.slice(0, 8)} live ${(live.get(x.fn) ?? ['none']).map(m => m.slice(0, 8))}`).join('; ') || 'none'}`)
