// The rest of the trial: the guest link of the one picture, opened as a stranger, stopped; then the file and its folder deleted for good; signed out.
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/10/try'
const FOLDER = process.argv[2], DIR = 'zz trial 27 Dec'
let n = 10
const { browser, context, page, errors } = await open({ end: 420000, state: `${out}/state.json` })
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
const item = name => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: typeof name === 'string' ? new RegExp(`^\\s*${name}\\s*$`) : name })
try {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await page.goto(`${base}/marketing/library?folder=${FOLDER}`, { waitUntil: 'domcontentloaded' })
  await page.getByText(/zz-trial-27-dec/).first().waitFor({ timeout: 45000 }); await page.waitForTimeout(2000)
  await page.getByText(/zz-trial-27-dec/).first().click({ button: 'right' }); await page.waitForTimeout(700); await shot('menu')
  await item(/Share a link/).click(); await page.waitForTimeout(700); await shot('share')
  await item(/24 hours/).first().click({ timeout: 8000 }); await page.waitForTimeout(3500); await shot('shared')
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'no clipboard: ' + e.message)
  const link = (clip.match(/https:\/\/\S+\/l\/[0-9a-f]{32}/) ?? [])[0]
  console.log('link copied:', link ? link.replace(/[0-9a-f]{26}$/, '…') : clip.slice(0, 120))
  if (link) {
    const g = await browser.newContext({ viewport: { width: 1100, height: 800 } }), p = await g.newPage()
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/guest.png` })
    const text = await p.evaluate(() => document.body.innerText)
    const pic = await p.evaluate(async () => { const a = [...document.querySelectorAll('a[href*="/f/"], img[src*="/f/"]')][0]; const u = a?.href ?? a?.src; if (!u) return 'no file on it'; const r = await fetch(u).catch(e => ({ status: e.message })); return `${r.status} ${r.headers?.get('content-type') ?? ''}` })
    console.log('a stranger sees:', text.replace(/\s+/g, ' ').slice(0, 160), '| the file:', pic)
    await page.getByText(/zz-trial-27-dec/).first().click({ button: 'right' }); await page.waitForTimeout(700)
    await item(/Share a link/).click(); await page.waitForTimeout(700); await item(/Stop the link/).click(); await page.waitForTimeout(3000)
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500)
    console.log('stopped, a stranger sees:', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 120)); await g.close()
  }
  // Deleted: the folder with its file, then for good from Recently deleted.
  await page.goto(`${base}/marketing/library?co=CMI`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500)
  await page.getByText(DIR, { exact: true }).first().click({ button: 'right' }); await page.waitForTimeout(700); await item('Delete').click(); await page.waitForTimeout(3500); await shot('binned')
  await page.goto(`${base}/marketing/library?bin=1`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500); await shot('bin')
  await page.getByText(DIR, { exact: true }).first().click({ button: 'right' }); await page.waitForTimeout(700); await item(/Delete for good/).click(); await page.waitForTimeout(700)
  await item(/^Delete .* for good$/).click(); await page.waitForTimeout(4500); await shot('gone')
  console.log('still in the bin:', await page.getByText(/zz trial|zz-trial/).count())
} catch (e) { console.log('STOPPED:', e.message.slice(0, 400)); await shot('stopped2').catch(() => {}) }
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
) : name })
try {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await page.goto(`${base}/marketing/library?folder=${FOLDER}`, { waitUntil: 'domcontentloaded' })
  await page.getByText(/zz-trial-27-dec/).first().waitFor({ timeout: 45000 }); await page.waitForTimeout(2000)
  await page.getByText(/zz-trial-27-dec/).first().click({ button: 'right' }); await page.waitForTimeout(700); await shot('menu')
  await item(/Share a link/).click(); await page.waitForTimeout(700); await shot('share')
  await item(/24 hours|1 day|a day/i).first().click(); await page.waitForTimeout(3500); await shot('shared')
  const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'no clipboard: ' + e.message)
  const link = (clip.match(/https:\/\/\S+\/l\/[0-9a-f]{32}/) ?? [])[0]
  console.log('link copied:', link ? link.replace(/[0-9a-f]{26}$/, '…') : clip.slice(0, 120))
  if (link) {
    const g = await browser.newContext({ viewport: { width: 1100, height: 800 } }), p = await g.newPage()
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/guest.png` })
    const text = await p.evaluate(() => document.body.innerText)
    const pic = await p.evaluate(async () => { const a = [...document.querySelectorAll('a[href*="/f/"], img[src*="/f/"]')][0]; const u = a?.href ?? a?.src; if (!u) return 'no file on it'; const r = await fetch(u).catch(e => ({ status: e.message })); return `${r.status} ${r.headers?.get('content-type') ?? ''}` })
    console.log('a stranger sees:', text.replace(/\s+/g, ' ').slice(0, 160), '| the file:', pic)
    await page.getByText(/zz-trial-27-dec/).first().click({ button: 'right' }); await page.waitForTimeout(700)
    await item(/Share a link/).click(); await page.waitForTimeout(700); await item(/Stop the link/).click(); await page.waitForTimeout(3000)
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500)
    console.log('stopped, a stranger sees:', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 120)); await g.close()
  }
  // Deleted: the folder with its file, then for good from Recently deleted.
  await page.goto(`${base}/marketing/library?co=CMI`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500)
  await page.getByText(DIR, { exact: true }).first().click({ button: 'right' }); await page.waitForTimeout(700); await item('Delete').click(); await page.waitForTimeout(3500); await shot('binned')
  await page.goto(`${base}/marketing/library?bin=1`, { waitUntil: 'domcontentloaded' }); await page.getByText(DIR, { exact: true }).first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500); await shot('bin')
  await page.getByText(DIR, { exact: true }).first().click({ button: 'right' }); await page.waitForTimeout(700); await item(/Delete for good/).click(); await page.waitForTimeout(700)
  await item(/^Delete .* for good$/).click(); await page.waitForTimeout(4500); await shot('gone')
  console.log('still in the bin:', await page.getByText(/zz trial|zz-trial/).count())
} catch (e) { console.log('STOPPED:', e.message.slice(0, 400)); await shot('stopped2').catch(() => {}) }
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
