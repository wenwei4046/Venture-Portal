// A look at production's rows, read only: node prod-rows.mjs "select … from …" — run from your worktree. One SELECT, no functions of the portal's, 200 rows at most.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const sql = process.argv[2].trim().replace(/;$/, '')
if (!/^(select|with)\b/i.test(sql) || /;|\b(insert|update|delete|merge|truncate|drop|alter|create|grant|revoke|call|do|set|copy|lock|nextval|setval)\b/i.test(sql.replace(/'[^']*'/g, "''")) || /\b(mkt|crm|hr|att|lead|post|submit|member|ingest|audit)_\w+\s*\(/i.test(sql)) throw new Error('one plain SELECT, without the portal\'s own functions')
const f = path.join(os.tmpdir(), `mv2-${process.pid}.sql`)
fs.writeFileSync(f, `select to_jsonb(q) as r from (${sql}) q limit 200`)
try {
  const said = execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', '-f', `"${f}"`], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6 })
  for (const r of JSON.parse(said.slice(said.indexOf('{'))).rows) console.log(JSON.stringify(r.r))
} finally { fs.rmSync(f) }
