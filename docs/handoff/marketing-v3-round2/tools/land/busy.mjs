// What each builder is doing now, and for how long: node busy.mjs — the last call without an answer, its age; steps in the last 10 minutes
import fs from 'node:fs'
const dir = 'C:/Users/wenwe/.claude/projects/C--Users-wenwe-Venture-Portal/64d1078b-fc08-4db7-8b45-bedfec164d1a/subagents/'
for (const line of fs.readFileSync(new URL('./active.txt', import.meta.url), 'utf8').trim().split('\n')) {
  const [id, name] = line.split(' ')
  let f = dir + `agent-${id}.jsonl`; if (!fs.existsSync(f)) { console.log(name, 'no record'); continue }
  const size = fs.statSync(f).size, len = Math.min(size, 1500000), b = Buffer.alloc(len), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, len, size - len); fs.closeSync(fd)
  const open = new Map(); let steps = 0, last = 0
  for (const l of b.toString('utf8').split('\n')) { let j; try { j = JSON.parse(l) } catch { continue }
    const t = Date.parse(j.timestamp ?? '') || 0; if (t) last = Math.max(last, t)
    const c = j.message?.content; if (!Array.isArray(c)) continue
    for (const x of c) { if (x.type === 'tool_use') { open.set(x.id, { t, n: x.name, d: x.input?.description ?? x.input?.file_path ?? x.input?.command ?? '' }); if (Date.now() - t < 600000) steps++ } else if (x.type === 'tool_result') open.delete(x.tool_use_id) } }
  const now = [...open.values()].at(-1), age = s => Math.round((Date.now() - s) / 1000)
  console.log(`${name.padEnd(11)} ${String(steps).padStart(3)} steps in 10 min · last sign ${age(last)}s ago · ${now ? `running ${age(now.t)}s: ${now.n} ${String(now.d).replace(/\s+/g, ' ').slice(0, 80)}` : 'thinking'}`)
}
