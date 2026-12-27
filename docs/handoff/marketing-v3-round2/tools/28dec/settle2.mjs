// node settle.mjs <worktree> <job.mjs> — the conflicts left standing by resolve2, one after another in each file: 'ours', 'in', 'both' (what comes in, then ours), or the text itself
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
const [root, job] = process.argv.slice(2)
const { default: jobs } = await import(pathToFileURL(job).href)
const RE = /<<<<<<< OURS\n([\s\S]*?)\|\|\|\|\|\|\| BASE\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> MAIN\n/g
for (const [f, picks] of Object.entries(jobs)) {
  const p = `${root}/${f}`, raw = fs.readFileSync(p, 'utf8'), crlf = raw.includes('\r\n')
  let n = 0
  const s = raw.replace(/\r\n/g, '\n').replace(RE, (_, a, m, b) => { const k = picks[n++]; if (k === undefined) throw new Error(`${f}: more conflicts than answers`); return k === 'ours' ? a : k === 'in' ? b : k === 'both' ? b + a : k === 'first' ? a + b : k })
  if (n !== picks.length) throw new Error(`${f}: ${n} conflicts, ${picks.length} answers`)
  fs.writeFileSync(p, crlf ? s.replace(/\n/g, '\r\n') : s)
  execFileSync('git', ['-C', root, 'add', f])
  console.log('settled', f, n)
}
