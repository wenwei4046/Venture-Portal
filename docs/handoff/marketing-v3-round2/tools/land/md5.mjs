// After a migration is on: are the functions it changed or made on production the ones its suite tested? node md5.mjs <version> — from the PR's worktree.
// Takes the names from <version>-apply.sql's body; the made ones from PGlite with the whole chain.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const [version] = process.argv.slice(2)
const text = fs.readFileSync(path.resolve(process.argv[1], '..', `${version}-apply.sql`), 'utf8')
const names = [...new Set([...text.matchAll(/(?:FUNCTION\s+|swap_check\(\s*')public\.([a-z_0-9]+)/gi)].map(m => m[1]))]
const { marketingDb } = await import(pathToFileURL(path.resolve('tests/member-sql/marketing-db.mjs')).href)
const m = await marketingDb(); await m.asSystem()
const made = Object.fromEntries((await m.q(`SELECT p.oid::regprocedure::text AS f, md5(replace(p.prosrc, chr(13), '')) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = ANY ($1)`, [names])).map(r => [r.f, r.md5]))
const f = path.resolve(process.argv[1], '..', 'md5.sql')
fs.writeFileSync(f, `select replace(p.oid::regprocedure::text, 'public.', '') as f, md5(replace(p.prosrc, chr(13), '')) as md5 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (${names.map(n => `'${n}'`).join(',')})`)
const said = execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', '-f', `"${f}"`], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 })
const live = Object.fromEntries(JSON.parse(said.slice(said.indexOf('{'))).rows.map(r => [r.f, r.md5]))
const all = Object.keys(live)
console.log('functions', all.length, '| not as tested:', all.filter(k => made[k] && made[k] !== live[k]).join(' ') || 'none', '| not in the suite’s database:', all.filter(k => !made[k]).join(' ') || 'none')
process.exit(0)
