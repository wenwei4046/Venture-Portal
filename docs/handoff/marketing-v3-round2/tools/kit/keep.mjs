// MV2_PORT=… node keep.mjs — a session lasts an hour: with under 12 minutes left one window renews it and saves it. Run it before a round of pictures.
import fs from 'node:fs'
import { open } from './pw.mjs'
const left = s => {
  const c = s.cookies.filter(c => /auth-token/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name)).map(c => c.value).join('')
  try { return JSON.parse(Buffer.from(decodeURIComponent(c).replace(/^base64-/, ''), 'base64').toString()).expires_at - Date.now() / 1000 } catch { return 0 }
}
const was = left(JSON.parse(fs.readFileSync('state-mkt.json')))
if (was > 720) { console.log('good for', Math.round(was / 60), 'min'); process.exit(0) }
const { browser, context, page } = await open({ state: 'state-mkt.json' })
await page.goto(`http://localhost:${process.env.MV2_PORT}/marketing/projects`, { waitUntil: 'load', timeout: 120000 })
await page.waitForTimeout(4000)
const now = await context.storageState()
console.log(page.url(), 'was', Math.round(was / 60), 'now', Math.round(left(now) / 60), 'min')
if (left(now) > 720) fs.writeFileSync('state-mkt.json', JSON.stringify(now))
else { console.log('signed out: run login.mjs again'); process.exitCode = 1 }
await browser.close()
