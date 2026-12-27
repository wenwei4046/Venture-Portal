// node resolve2.mjs <worktree> — a merge's conflicts, from the three versions git holds. Settled here: DESIGN.md's version index (both, the higher number on
// top), CHAIN (what comes in, then what is ours alone), the SQL suites' `test` line, and, in *.md alone, one paragraph changed by both in different places
// (word by word). Anything else stays standing, with its base, and is printed.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
const root = process.argv[2]
const git = (...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1e9 })
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mrg-'))
const three = (o, b, t, extra = []) => {
  const [fo, fb, ft] = ['o', 'b', 't'].map(n => path.join(tmp, n))
  fs.writeFileSync(fo, o); fs.writeFileSync(fb, b); fs.writeFileSync(ft, t)
  const r = spawnSync('git', ['merge-file', '-p', ...extra, '-L', 'OURS', '-L', 'BASE', '-L', 'MAIN', fo, fb, ft], { encoding: 'utf8', maxBuffer: 1e9 })
  return { text: r.stdout, clean: r.status === 0 }
}
const ver = l => { const m = /^- \*\*v4\.(\d+)\*\*/.exec(l); return m ? Number(m[1]) : null }
const lines = t => t.split('\n').filter(Boolean)
const fine = (a, m, b) => {
  const cut = t => t.split(/(\s+)/).map(x => JSON.stringify(x)).join('\n') + '\n'
  const r = three(cut(a), cut(m), cut(b))
  return r.clean ? r.text.split('\n').filter(Boolean).map(x => JSON.parse(x)).join('') : null
}
const RE = /<<<<<<< OURS\n([\s\S]*?)\|\|\|\|\|\|\| BASE\n([\s\S]*?)=======\n([\s\S]*?)>>>>>>> MAIN\n/g
for (const f of git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean)) {
  const p = `${root}/${f}`, crlf = fs.readFileSync(p, 'utf8').includes('\r\n')
  const [base, ours, theirs] = [1, 2, 3].map(n => { try { return git('show', `:${n}:${f}`).replace(/\r\n/g, '\n') } catch { return null } })
  if (base === null || ours === null || theirs === null) { console.log(`${f}: added or deleted on one side — by hand`); continue }
  let s, left = 0
  if (f === 'tests/member-sql/package.json') {
    const [bj, oj, tj] = [base, ours, theirs].map(x => JSON.parse(x))
    for (const [k, v] of Object.entries(oj.scripts)) if (!(k in tj.scripts)) tj.scripts[k] = v
    const cmds = x => x.scripts.test.split(' && ')
    const extra = cmds(oj).filter(c => !cmds(tj).includes(c) && !cmds(bj).includes(c))
    tj.scripts.test = [...cmds(tj), ...extra].join(' && ')
    s = JSON.stringify(tj, null, 2) + '\n'
    console.log(f, '+', extra.join(' | ') || 'nothing')
  } else {
    s = three(ours, base, theirs, ['--diff3']).text.replace(RE, (all, a, m, b) => {
      const [x, y] = [lines(a), lines(b)]
      if (f === 'docs/DESIGN.md' && [...x, ...y].every(l => ver(l) !== null)) {
        const out = [...y, ...x.filter(l => !y.includes(l))].sort((l, k) => ver(k) - ver(l)), nums = out.map(ver)
        if (new Set(nums).size === nums.length) return out.join('\n') + '\n'
      }
      if (f === 'tests/member-sql/marketing-db.mjs' && [...x, ...y].every(l => /^\s*('\d{14}_\w+\.sql',?\s*)+\]?;?\s*$/.test(l))) {
        const names = t => t.match(/'\d{14}_\w+\.sql'/g) ?? []
        const all_ = [...names(b), ...names(a).filter(n => !names(b).includes(n))], out = []
        for (let i = 0; i < all_.length; i += 2) out.push('  ' + all_.slice(i, i + 2).join(', '))
        console.log(f, 'CHAIN ends', all_.slice(-6).map(n => n.slice(1, 15)).join(' '))
        return out.join(',\n') + (a.trimEnd().endsWith(']') || b.trimEnd().endsWith(']') ? ']' : ',') + '\n'
      }
      if (f.endsWith('.md')) { const r = fine(a, m, b); if (r !== null) { console.log(f, 'one paragraph, word by word:', a.slice(0, 60).replace(/\n/g, ' ')); return r } }
      left++
      console.log(`\n${f}: LEFT\n<<< OURS\n${a.slice(0, 1800)}||| BASE\n${m.slice(0, 1200)}=== IN\n${b.slice(0, 1800)}>>>`)
      return all
    })
  }
  fs.writeFileSync(p, crlf ? s.replace(/\n/g, '\r\n') : s)
  if (!left) { git('add', f); console.log('resolved', f) }
}
fs.rmSync(tmp, { recursive: true, force: true })
const t = fs.readFileSync(`${root}/docs/DESIGN.md`, 'utf8').replace(/\r\n/g, '\n').split('\n')
const nums = t.map(ver).filter(n => n !== null && n >= 340)
const dup = nums.filter((n, i) => nums.indexOf(n) !== i)
console.log('index:', nums.slice(0, 16).join(' '), dup.length ? `TWICE ${dup.join(' ')}` : '', nums.every((n, i, l) => !i || l[i - 1] > n) ? 'in order' : 'NOT IN ORDER')
