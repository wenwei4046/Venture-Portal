// Prints whoever has given no sign for N minutes, or whose one command runs that long: node stuck.mjs [8]
import fs from 'node:fs'
const N = Number(process.argv[2] ?? 8) * 60000, dir = 'C:/Users/wenwe/.claude/projects/C--Users-wenwe-Venture-Portal/64d1078b-fc08-4db7-8b45-bedfec164d1a/subagents/'
for (const line of fs.readFileSync(new URL('./active.txt', import.meta.url), 'utf8').trim().split('\n')) {
  const [id, name] = line.split(' '), f = dir + `agent-${id}.jsonl`
  if (!id || !fs.existsSync(f)) continue
  const size = fs.statSync(f).size, len = Math.min(size, 900000), b = Buffer.alloc(len), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, len, size - len); fs.closeSync(fd)
  const open = new Map(); let last = 0
  for (const l of b.toString('utf8').split('\n')) { let j; try { j = JSON.parse(l) } catch { continue }
    const t = Date.parse(j.timestamp ?? '') || 0; last = Math.max(last, t)
    const c = j.message?.content; if (Array.isArray(c)) for (const x of c) { if (x.type === 'tool_use' && t) open.set(x.id, { t, n: x.name, d: x.input?.description ?? '' }); else if (x.type === 'tool_result') open.delete(x.tool_use_id) } }
  const now = [...open.values()].at(-1), quiet = Date.now() - last
  if (now && Date.now() - now.t > N) console.log(`${name}: one command for ${Math.round((Date.now() - now.t) / 60000)} min — ${now.n} ${now.d.slice(0, 90)}`)
  else if (!now && quiet > N) console.log(`${name}: no sign for ${Math.round(quiet / 60000)} min`)
}
