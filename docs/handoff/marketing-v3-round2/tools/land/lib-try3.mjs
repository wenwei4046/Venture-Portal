// The rest of the trial: the guest link of the one picture, opened as a stranger, stopped; then the file and its folder deleted for good.
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/10/try'
const FOLDER = process.argv[2], DIR = 'zz trial 27 Dec'
let n = 20
const { browser, context, page, errors } = await open({ end: 420000, state: `${out}/state.json` })
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const press = async (re, wait = 700) => { await item(re).click({ timeout: 8000 }); await page.waitForTimeout(wait) }
const right = async re => { await page.getByText(re).first().click({ button: 'right' }); await page.waitForTimeout(700) }
try {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await page.goto(`${base}/marketing/library?folder=${FOLDER}`, { waitUntil: 'domcontentloaded' })
  await page.getByText(/zz-trial-27-dec/).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(2000)
  await right(/zz-trial-27-dec/); await press(/Share a link/); await press(/24 hours/, 3500); await shot('shared')
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'no clipboard: ' + e.message)
  const link = (clip.match(/https:\/\/\S+\/l\/[0-9a-f]{32}/) ?? [])[0]
  console.log('link copied:', link ? link.replace(/[0-9a-f]{26}$/, '…') : clip.slice(0, 120))
  if (link) {
    const g = await browser.newContext({ viewport: { width: 1100, height: 800 } }), p = await g.newPage()
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/guest.png` })
    const text = await p.evaluate(() => document.body.innerText)
    const pic = await p.evaluate(async () => { const a = document.querySelector('a[href*="/f/"], img[src*="/f/"]'); const u = a?.href ?? a?.src; if (!u) return 'no file on it'; const r = await fetch(u).catch(e => ({ status: e.message })); return `${r.status} ${r.headers?.get('content-type') ?? ''}` })
    console.log('a stranger sees:', text.replace(/\s+/g, ' ').slice(0, 160), '| the file:', pic)
    await right(/zz-trial-27-dec/); await press(/Share a link/); await press(/Stop the link/, 3000)
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500)
    console.log('stopped, a stranger sees:', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 120)); await g.close()
  }
  await page.goto(`${base}/marketing/library?co=CMI`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500)
  await right(DIR); await press(/^\s*Delete\s*$/, 3500); await shot('binned')
  await page.goto(`${base}/marketing/library?bin=1`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500); await shot('bin')
  await right(DIR); await press(/Delete for good/); await press(/Delete .+ for good/, 4500); await shot('gone')
  console.log('still in the bin:', await page.getByText(/zz trial|zz-trial/).count())
} catch (e) { console.log('STOPPED:', e.message.slice(0, 400)); await shot('stopped').catch(() => {}) }
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
