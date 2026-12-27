// Replacements in files of the worktree, each found exactly once, line endings kept: node edit.mjs <root> <edits.mjs>
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
const [root, list] = process.argv.slice(2)
const { default: edits } = await import(pathToFileURL(list).href)
for (const [file, pairs] of Object.entries(edits)) {
  const path = `${root}/${file}`
  let s = fs.readFileSync(path, 'utf8')
  const crlf = s.includes('\r\n')
  s = s.replace(/\r\n/g, '\n')
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1
    if (n !== 1) throw new Error(`${file}: found ${n} times: ${a.slice(0, 120)}`)
    s = s.replace(a, () => b)
  }
  fs.writeFileSync(path, crlf ? s.replace(/\n/g, '\r\n') : s)
  console.log('ok', file, pairs.length)
}
