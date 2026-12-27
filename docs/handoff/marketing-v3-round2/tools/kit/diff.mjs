// What differs between the prototype's words and ours: node diff.mjs <dir>/<name> [dy ours is moved by] [min x]
import fs from 'node:fs'
const [base, dy = '0', minx = '250'] = process.argv.slice(2)
const [p, o] = ['p', 'o'].map(s => JSON.parse(fs.readFileSync(`${base}-${s}.json`, 'utf8')).filter(e => e.x >= +minx))
const near = (a, list) => list.filter(b => b.t === a.t && !b.used).sort((x, y) => Math.hypot(x.x - a.x, x.y + +dy - a.y) - Math.hypot(y.x - a.x, y.y + +dy - a.y))[0]
const f = n => Math.round(n * 10) / 10
for (const a of p) {
  const b = near(a, o)
  if (!b || (a.t.startsWith('<') && Math.hypot(b.x - a.x, b.y + +dy - a.y) > 30)) { console.log('— only the prototype', a.t, `${f(a.x)},${f(a.y)} ${f(a.w)}x${f(a.h)}`, a.s, a.k); continue }
  b.used = true
  const d = []
  if (Math.abs(a.x - b.x) > .6) d.push(`x ${f(a.x)}→${f(b.x)}`)
  if (Math.abs(a.y - b.y - +dy) > .6) d.push(`y ${f(a.y)}→${f(b.y + +dy)}`)
  if (Math.abs(a.w - b.w) > .8) d.push(`w ${f(a.w)}→${f(b.w)}`)
  if (Math.abs(a.h - b.h) > .8) d.push(`h ${f(a.h)}→${f(b.h)}`)
  for (const k of ['s', 'k', 'l', 'c', 'bg', 'r']) if (a[k] !== b[k]) d.push(`${k} ${a[k]}→${b[k]}`)
  if (d.length) console.log(a.t.slice(0, 40), `@${f(a.x)},${f(a.y)}`, '|', d.join(' · '))
}
for (const b of o) if (!b.used) console.log('+ only ours', b.t.slice(0, 40), `${f(b.x)},${f(b.y + +dy)} ${f(b.w)}x${f(b.h)}`, b.s, b.k)
