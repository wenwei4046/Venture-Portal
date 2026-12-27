// One heavy job at a time on this PC (five builders share 31 GB): node heavy.mjs <command…> — waits its turn, runs it here, gives the turn on.
// Heavy = tsc, eslint over the whole of src, more than ~20 test files at once, next build.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
// Two turns since 27 Dec 18:05: the second one only while the PC has 7 GB free.
const turns = ['.heavy', '.heavy2'].map(n => 'C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/kit/' + n)
let lock = turns[0], k = 0
const asked = process.argv.slice(2).join(' ')
// 27 Dec 18:15: a type check of the whole repo took 5 GB and over five minutes of this PC, twelve times over. GitHub does it on every push.
if (/typescript[\\/]bin[\\/]tsc|\btsc\b|run-tsc/.test(asked) && !process.env.HEAVY_ALLOW) {
  console.log('No whole type check on this PC (5 GB, 5 minutes, and everybody waits): push, and read "Next.js build check" of the PR (gh pr checks <n>), about 4 minutes on GitHub. ESLint and Vitest for the files you changed only; CI runs the rest.')
  process.exit(75)
}
const alone = /next(\.cmd)?\b.*\bbuild\b/.test(asked)
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const t0 = Date.now()
for (;;) {
  k = k ? 0 : 1; lock = turns[k]
  if (k && (alone || os.freemem() < 9e9)) { await new Promise(r => setTimeout(r, 1500)); continue }
  try { fs.mkdirSync(lock); fs.writeFileSync(lock + '/pid', String(process.pid)); break } catch {
    let pid = 0; try { pid = +fs.readFileSync(lock + '/pid', 'utf8') } catch {}
    let age = 0; try { age = Date.now() - fs.statSync(lock).mtimeMs } catch {}
    if ((pid && !alive(pid)) || (!pid && age > 20000)) { fs.rmSync(lock, { recursive: true, force: true }); continue }
    if (Date.now() - t0 > 25 * 60000) { console.log('waited 25 minutes for the turn: try again later'); process.exit(75) }
    await new Promise(r => setTimeout(r, 1500 + Math.random() * 1500))
  }
}
const waited = Math.round((Date.now() - t0) / 1000)
const give = () => fs.rmSync(lock, { recursive: true, force: true })
const c = spawn(process.argv.slice(2).map(a => (/[\s()\[\]]/.test(a) ? `"${a}"` : a)).join(' '), { shell: true, stdio: 'inherit' })
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { c.kill(); give(); process.exit(130) })
c.on('exit', code => { give(); if (waited > 5) console.log(`(waited ${waited}s for the turn)`); process.exit(code ?? 1) })
