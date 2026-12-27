// swap(file, [[old, new] …]): each old text exactly once, whatever the file's line ends; put(file, text): a new file, CRLF as this checkout has.
import fs from 'node:fs'
import path from 'node:path'
export const ROOT = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access'
export function swap(file, pairs) {
  const f = path.join(ROOT, file)
  const raw = fs.readFileSync(f, 'utf8')
  const crlf = raw.includes('\r\n')
  let s = raw.replace(/\r\n/g, '\n')
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1
    if (n !== 1) throw new Error(`${file}: ${n}× ${JSON.stringify(a.slice(0, 90))}`)
    s = s.replace(a, () => b)
  }
  fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s)
  console.log('ok', file, pairs.length)
}
export function put(file, text) {
  const f = path.join(ROOT, file)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, text.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n'))
  console.log('put', file)
}
