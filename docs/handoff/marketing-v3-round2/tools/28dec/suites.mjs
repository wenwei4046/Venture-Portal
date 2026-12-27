// What the member-sql list names against what is there: node suites.mjs <worktree> [--fix]
import fs from 'node:fs'
const [root, fix] = process.argv.slice(2)
const dir = `${root}/tests/member-sql`, p = `${dir}/package.json`
const raw = fs.readFileSync(p, 'utf8'), there = new Set(fs.readdirSync(dir).filter(f => f.endsWith('.mjs')))
const named = [...raw.matchAll(/node ([\w-]+\.mjs)/g)].map(m => m[1])
const twice = named.filter((f, i) => named.indexOf(f) !== i), gone = [...new Set(named.filter(f => !there.has(f)))]
console.log(`${named.length} named; not there: ${gone.join(' ') || 'none'}; twice: ${twice.join(' ') || 'none'}; there and not named: ${[...there].filter(f => /^validate-/.test(f) && !named.includes(f)).join(' ') || 'none'}`)
if (fix) { let t = raw; for (const f of gone) t = t.split(` && node ${f}`).join(''); fs.writeFileSync(p, t); console.log('taken out:', gone.join(' ')) }
