// Production's own body of a function, read only: node prod-fn.mjs <name> [<name> …] [--out dir] — run from your worktree. Prints CREATE … (LF) and its md5.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const args = process.argv.slice(2), at = args.indexOf('--out'), dir = at >= 0 ? args.splice(at, 2)[1] : null
if (!args.length || args.some(a => !/^[a-z_][a-z0-9_]*$/.test(a))) throw new Error('names of functions only')
const sql = `select p.oid::regprocedure::text as sig, md5(replace(p.prosrc, chr(13), '')) as md5, replace(pg_get_functiondef(p.oid), chr(13), '') as def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in (${args.map(a => `'${a}'`).join(',')}) order by 1`
const said = execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', `"${sql.replace(/"/g, '\\"')}"`], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 })
const { rows } = JSON.parse(said.slice(said.indexOf('{')))
for (const r of rows) {
  if (dir) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(`${dir}/${r.sig.replace(/^public\./, '').replace(/[^a-z0-9_]+/g, '_')}.sql`, r.def + '\n'); console.log(r.sig, r.md5) }
  else console.log(`-- ${r.sig}  md5(prosrc) ${r.md5}\n${r.def}\n`)
}
for (const a of args) if (!rows.some(r => r.sig.replace(/^public\./, '').startsWith(a + '('))) console.log('not on production:', a)
