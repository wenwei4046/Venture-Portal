// How a live function differs from the suite's: node x-body.mjs <name> … — from the integration worktree.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const names = process.argv.slice(2)
const { marketingDb } = await import(pathToFileURL(path.resolve('tests/member-sql/marketing-db.mjs')).href)
const m = await marketingDb(); await m.asSystem()
const mine = Object.fromEntries((await m.q(`SELECT p.oid::regprocedure::text AS f, replace(p.prosrc, chr(13), '') AS b FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = ANY ($1)`, [names])).map(r => [r.f, r.b]))
const f = path.resolve(process.argv[1], '..', 'x-body.sql')
fs.writeFileSync(f, `select replace(p.oid::regprocedure::text, 'public.', '') as f, replace(p.prosrc, chr(13), '') as b from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (${names.map(n => `'${n}'`).join(',')})`)
const said = execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', '-f', `"${f}"`], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 })
for (const r of JSON.parse(said.slice(said.indexOf('{'))).rows) {
  const a = (mine[r.f] ?? '').split('\n'), b = r.b.split('\n')
  if (a.join('\n') === b.join('\n')) { console.log(r.f, 'the same'); continue }
  // Without comments and with one space for any white: is anything left?
  const bare = x => x.join('\n').replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim()
  console.log(r.f, bare(a) === bare(b) ? 'differs by comments and spaces alone' : 'DIFFERS')
  const inA = a.filter(l => !b.includes(l)), inB = b.filter(l => !a.includes(l))
  for (const l of inA.slice(0, 8)) console.log('   suite:', l.trim().slice(0, 170))
  for (const l of inB.slice(0, 8)) console.log('   live :', l.trim().slice(0, 170))
}
process.exit(0)
