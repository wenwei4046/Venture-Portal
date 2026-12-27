// node renumber.mjs <worktree> <old> <new> <words of the entry's title> — a DESIGN.md number of this branch's own that main has given to something else meanwhile
import fs from 'node:fs'
const [root, a, b, title] = process.argv.slice(2)
if (!title) throw new Error('whose entry? give some words of its title')
const f = `${root}/docs/DESIGN.md`
let n = 0
const s = fs.readFileSync(f, 'utf8').split('\n').map(l => (l.includes(`v4.${a}`) && l.includes(title) ? (n++, l.replace(`v4.${a}`, `v4.${b}`)) : l)).join('\n')
if (n !== 1) throw new Error(`${n} lines have v4.${a} and "${title}"`)
fs.writeFileSync(f, s)
console.log(root.split('/').pop(), `v4.${a} -> v4.${b}`)
