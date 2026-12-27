// node run.mjs <suite> … — each named suite side by side, three at a time, each with an end; what failed says how.
import { spawn } from 'node:child_process'
const dir = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-product/tests/member-sql'
const list = process.argv.slice(2).map(f => (f.startsWith('validate-') ? f : `validate-marketing-${f}`) + (f.endsWith('.mjs') ? '' : '.mjs'))
let i = 0, bad = 0
const one = f => new Promise(done => {
  const p = spawn(process.execPath, [f], { cwd: dir, timeout: 100_000 })
  let out = ''
  p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { out += d })
  p.on('close', code => {
    const lines = out.trim().split('\n')
    if (code === 0) console.log(`ok ${f}: ${lines.at(-1)}`)
    else { bad++; console.log(`FAILED ${f} (${code ?? 'took too long'})\n${lines.slice(-28).join('\n')}\n`) }
    done()
  })
})
await Promise.all([0, 1, 2].map(async () => { while (i < list.length) await one(list[i++]) }))
console.log(`${list.length} suites, ${bad} failed`)
