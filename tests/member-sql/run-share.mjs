// One share of this package's checks, for CI: `node run-share.mjs 2/6` runs every sixth check from the second on. The list
// is package.json's own "test" line, so a check added there is in a share by itself; one written and not added there fails
// here (2026-12-26: six were never run).
// Each check is a PGlite database of its own, so the shares may run side by side.
import { readFile, readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [share, of] = (process.argv[2] ?? '1/1').split('/').map(Number)
if (!(Number.isInteger(share) && Number.isInteger(of) && share >= 1 && share <= of)) throw new Error('Which share? e.g. 2/6')
const { scripts } = JSON.parse(await readFile(new URL('./package.json', import.meta.url), 'utf8'))
const files = scripts.test.split('&&').map(step => {
  const file = /^node ([\w.-]+\.mjs)$/.exec(step.trim())?.[1]
  if (!file) throw new Error(`Not a plain "node <file>.mjs" step: ${step.trim()}`)
  return file
})
const forgotten = (await readdir(new URL('.', import.meta.url))).filter(f => /^validate-.*\.mjs$/.test(f) && !files.includes(f))
if (forgotten.length) { console.error(`::error::Not on package.json's "test" line, so nobody runs them: ${forgotten.join(', ')}`); process.exit(1) }
const mine = files.filter((_, i) => i % of === share - 1), started = Date.now()
console.log(`share ${share} of ${of}: ${mine.length} of ${files.length} checks`)
for (const file of mine) {
  const at = Date.now(), { status } = spawnSync(process.execPath, [file], { cwd: fileURLToPath(new URL('.', import.meta.url)), stdio: 'inherit' })
  console.log(`${file}: ${((Date.now() - at) / 1000).toFixed(1)}s`)
  if (status !== 0) { console.error(`::error::${file} failed`); process.exit(status ?? 1) }
}
console.log(`share ${share} of ${of} done in ${Math.round((Date.now() - started) / 1000)}s`)
