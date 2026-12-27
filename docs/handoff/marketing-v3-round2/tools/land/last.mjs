// The last few steps of a builder, short: node last.mjs <agent id> [n]
import fs from 'node:fs'
const [id, n = '4'] = process.argv.slice(2)
const f = `C:/Users/wenwe/.claude/projects/C--Users-wenwe-Venture-Portal/64d1078b-fc08-4db7-8b45-bedfec164d1a/subagents/agent-${id}.jsonl`
const fd = fs.openSync(f, 'r'), size = fs.fstatSync(fd).size, len = Math.min(size, 400000), b = Buffer.alloc(len)
fs.readSync(fd, b, 0, len, size - len)
const lines = b.toString('utf8').trim().split('\n').slice(-n)
for (const l of lines) { try { const j = JSON.parse(l), c = j.message?.content
  console.log(j.timestamp, j.type, Array.isArray(c) ? c.map(x => x.type === 'text' ? 'TEXT ' + x.text.slice(0, 500) : x.type === 'tool_use' ? 'USE ' + x.name + ' ' + JSON.stringify(x.input).slice(0, 600) : x.type === 'tool_result' ? 'RESULT ' + JSON.stringify(x.content).slice(0, 300) : x.type).join(' | ') : String(c).slice(0, 300)) } catch { console.log('(a cut line)') } }
console.log('now', new Date().toISOString())
