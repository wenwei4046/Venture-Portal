// node after.mjs <worktree> <other worktree>:<migration> … — the other branches' migrations put on after this worktree's whole chain, one after another (PGlite)
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const [root, ...more] = process.argv.slice(2)
const { marketingDb } = await import(pathToFileURL(path.resolve(root, 'tests/member-sql/marketing-db.mjs')).href)
const m = await marketingDb(); await m.asSystem()
await m.db.exec('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid, function_key text, action text, scope text)')
for (const x of more) {
  const [w, f] = x.split('|')
  const dir = `${w}/supabase/migrations`
  const name = fs.readdirSync(dir).find(n => n.startsWith(f))
  try { await m.db.exec(fs.readFileSync(`${dir}/${name}`, 'utf8').replace(/\r\n/g, '\n')); console.log('ok   ', name) } catch (e) { console.log('FAILS', name, '-', String(e.message).slice(0, 300)); await m.db.exec('ROLLBACK').catch(() => {}) }
}
process.exit(0)
