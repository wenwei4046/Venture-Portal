// The Library tried for real on production, once: a folder of its own, one picture sent up, what the AI reads in it, a guest
// link opened as a stranger and stopped, then everything deleted for good. VP_PW=… node lib-try.mjs
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/10/try'
fs.mkdirSync(out, { recursive: true })
const DIR = 'zz trial 27 Dec', PIC = 'zz-trial-27-dec.png'
let n = 0
const o = await open({ end: 420000 })
const { browser, context, page, errors } = o
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
const say = (...a) => console.log(...a)
try {
  // The picture: words on it an AI has to read.
  await page.setContent(`<body style="margin:0"><div style="width:900px;height:600px;background:#dfe9f5;display:grid;place-items:center;font:700 54px sans-serif;color:#1d3f7a"><div style="text-align:center"><div style="width:420px;height:150px;border-radius:40px;background:#2c5fae;margin:0 auto 36px"></div>LIBRARY TRIAL 7351</div></div>`)
  await page.setViewportSize({ width: 900, height: 600 }); await page.screenshot({ path: `${out}/${PIC}` }); await page.setViewportSize({ width: 1440, height: 900 })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await page.goto(base + '/login', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('input[type="email"]'); await page.waitForTimeout(1500)
  await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
  await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
  await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
  await page.goto(base + '/marketing/library?co=CMI', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('[data-mv-room]', { state: 'attached' }); await page.waitForTimeout(2500)
  await page.getByRole('button', { name: 'New folder', exact: true }).first().click(); await page.waitForTimeout(700)
  await page.keyboard.type(DIR); await page.keyboard.press('Enter'); await page.waitForTimeout(3000); await shot('folder')
  await page.getByText(DIR, { exact: true }).first().dblclick(); await page.waitForTimeout(2000)
  if (!/folder=/.test(page.url())) { await page.getByText(DIR, { exact: true }).first().click(); await page.waitForTimeout(1500) }
  say('in the folder:', page.url().replace(base, ''))
  await page.locator('input[type="file"][aria-label="Upload files"]').setInputFiles(`${out}/${PIC}`)
  await page.getByText(/zz-trial-27-dec/).first().waitFor({ timeout: 45000 }); await page.waitForTimeout(6000); await shot('uploaded')
  say('said:', (await page.getByRole('status').allInnerTexts()).join(' | '))
  await page.waitForTimeout(24000)
  await page.getByText(/zz-trial-27-dec/).first().click(); await page.waitForTimeout(1800); await shot('file')
  const reads = page.getByRole('button', { name: /What AI reads/ }).first()
  if (await reads.count()) { await reads.click(); await page.waitForTimeout(1500) }
  await shot('reads')
  const words = await page.evaluate(() => document.body.innerText)
  say('AI read the number on it:', /7351/.test(words), '| AI said:', (words.match(/[^\n]*(7351|sofa|blue)[^\n]*/gi) ?? []).slice(0, 4).join(' / '))
} catch (e) { say('STOPPED:', e.message.slice(0, 400)); await shot('stopped').catch(() => {}) }
await context.storageState({ path: `${out}/state.json` })
say('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await browser.close()
