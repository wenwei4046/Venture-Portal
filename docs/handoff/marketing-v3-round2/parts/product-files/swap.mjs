// node swap.mjs <file> <job.mjs> — exact-once swaps, the file's own line ends kept. The job exports [[old, new], …].
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const [file, job] = process.argv.slice(2)
const raw = await readFile(file, 'utf8')
const crlf = raw.includes('\r\n')
let text = raw.replace(/\r\n/g, '\n')
const { default: swaps } = await import(pathToFileURL(job).href)
let bad = 0
for (const [i, [was, now]] of swaps.entries()) {
  const n = text.split(was).length - 1
  if (n !== 1) { console.error(`#${i + 1}: there ${n} times: ${was.slice(0, 90).replace(/\n/g, '⏎')}`); bad++; continue }
  text = text.replace(was, () => now)
}
if (bad) process.exit(1)
await writeFile(file, crlf ? text.replace(/\n/g, '\r\n') : text)
console.log(`${file.split(/[\\/]/).pop()}: ${swaps.length} swaps`)
