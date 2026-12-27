// node idle.mjs <pc|phone> <path> [minutes] [hidden] — a page left alone on the wound clock: what it goes on asking for by itself.
import { open, db, wait, tally, APP } from './lib.mjs'
const [face, path, minutes = '10', hidden] = process.argv.slice(2)
const of = `idle-${face}-${path.replace(/\W+/g, '_')}-${hidden ?? 'seen'}`
const b = await open({ phone: face === 'phone', of, end: 110000 })
const p = b.page
try {
  await p.clock.install()
  await p.goto(APP + path, { waitUntil: 'load', timeout: 60000 })
  for (let i = 0; i < 8; i++) { await p.clock.runFor(1000); await wait(120) }
  await wait(500)
  if (hidden) { await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')) }); await wait(300) }
  await db('/__take?of=' + of); const n0 = b.asked.length
  for (let i = 0; i < Number(minutes) * 6; i++) { await p.clock.runFor(10000); await wait(60) }
  await wait(400)
  const l = await db('/__take?of=' + of), a = b.asked.slice(n0)
  console.log(`${face} ${path} ${hidden ?? 'seen'} ${minutes} min | of the app ${a.length} ${JSON.stringify(tally(a.map(x => x.kind + ' ' + x.path)))} | reads ${l.length} ${JSON.stringify(tally(l.map(x => x.by + ' ' + x.what)))}`)
} finally { await b.close() }
