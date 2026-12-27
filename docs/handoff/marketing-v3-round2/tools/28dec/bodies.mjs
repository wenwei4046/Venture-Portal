// node bodies.mjs <worktree> <fn> … — the bodies as the worktree's whole chain leaves them (PGlite)
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const [root, ...names] = process.argv.slice(2)
const { marketingDb } = await import(pathToFileURL(path.resolve(root, 'tests/member-sql/marketing-db.mjs')).href)
const m = await marketingDb(); await m.asSystem()
for (const r of await m.q(`SELECT p.oid::regprocedure::text AS f, replace(pg_get_functiondef(p.oid), chr(13), '') AS d FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = ANY ($1) ORDER BY 1`, [names])) console.log(`-- ${r.f}\n${r.d}\n`)
process.exit(0)
