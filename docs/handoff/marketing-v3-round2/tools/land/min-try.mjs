// Minutes tried for real on production: one of its own (ZZ TRY 27) written, read again, done for a PIC who gets nothing, the link opened by a
// stranger, stopped; edited; deleted. Nobody else is put in it, no answer is given (that would ring somebody). VP_PW=… node min-try.mjs [from] [to]
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/7/try', NAME = 'ZZ TRY 27'
const from = +(process.argv[2] ?? 1), last = +(process.argv[3] ?? 99)
fs.mkdirSync(out, { recursive: true })
const had = fs.existsSync(`${out}/state.json`)
const { browser, context, page, errors } = await open({ end: 420000, ...(had ? { state: `${out}/state.json` } : {}) })
let n = from * 10
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(3, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const wait = ms => page.waitForTimeout(ms)
const at = () => page.url().replace(base, '')
const keep = f => (fs.existsSync(`${out}/${f}`) ? fs.readFileSync(`${out}/${f}`, 'utf8') : '')
const go = async (path, ms = 3500) => { await page.goto(base + path, { waitUntil: 'domcontentloaded' }); await page.waitForSelector('[data-mv-room]', { state: 'attached', timeout: 40000 }); await wait(ms) }
const mine = async () => { await go(keep('at.txt')) }
const steps = [
  ['sign in', async () => {
    if (had) return
    await page.goto(base + '/login', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type="email"]'); await wait(1500)
    await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
    await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
    await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
  }],
  ['new minutes', async () => {
    await go('/marketing/projects'); await page.locator('header button[aria-haspopup="menu"], [data-mv-room] button[title*="New"]').last().click({ timeout: 8000 }).catch(async () => { await page.getByRole('button', { name: /^New/ }).first().click() })
    await wait(700); await shot('plus'); await item(/New Minutes/).click(); await wait(3000); await shot('templates')
    console.log('  templates:', (await page.getByRole('dialog').last().innerText()).replace(/\s+/g, ' ').slice(0, 260))
  }],
  ['write them', async () => {
    if (!(await page.getByRole('dialog').count())) { await go('/marketing/projects'); await page.locator('header button[aria-haspopup="menu"]').last().click(); await wait(700); await item(/New Minutes/).click(); await wait(3000) }
    await page.getByRole('dialog').last().locator('button b').first().click(); await wait(4500); await shot('blank'); console.log('  at', at())
    await page.getByLabel('Title', { exact: true }).fill(NAME); await wait(400)
    const words = page.locator('[data-part] textarea, [data-part] input[type="text"], [data-part] input:not([type])')
    console.log('  fields:', await words.count())
    await words.first().fill('A word typed to see that it stays.'); await wait(5000); await shot('written')
    fs.writeFileSync(`${out}/at.txt`, at()); console.log('  at', at())
  }],
  ['read them again', async () => {
    await mine(); await shot('again')
    const got = await page.locator('[data-mv-room]').first().evaluate(el => [...el.querySelectorAll('input, textarea')].map(x => x.value).filter(Boolean).join(' | ') + ' || ' + el.innerText.replace(/\s+/g, ' ').slice(0, 300))
    console.log('  after a reload:', got.slice(0, 420))
  }],
  ['done, for a PIC', async () => {
    await mine(); await page.getByLabel('Title', { exact: true }).fill(NAME); await page.getByRole('textbox', { name: 'Ideation' }).fill('Words of the trial, for nobody.'); await wait(4000)
    // Somebody has to have been there; nobody hears of it (only a PIC's answer rings, and none is given).
    if (await page.getByRole('button', { name: 'Add', exact: true }).count()) { await page.getByRole('button', { name: 'Add', exact: true }).first().click(); await wait(800); await shot('people'); await page.getByText('Izzul', { exact: true }).last().click(); await wait(500); await page.keyboard.press('Escape'); await wait(3500) }
    await page.getByRole('button', { name: 'Done', exact: true }).first().click({ timeout: 8000 }); await wait(1200); await shot('asked')
    if (await page.getByLabel('PIC’s name').count()) {
      await page.getByLabel('PIC’s name').fill('Nobody'); await page.getByLabel('PIC’s WhatsApp').fill('0120000000'); await page.locator('form').getByRole('button', { name: 'Done' }).last().click(); await wait(4500)
    }
    await shot('done'); console.log('  at', at())
  }],
  ['the link, by a stranger', async () => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base }); await mine(); await shot('sent')
    await page.getByRole('button', { name: /Send link|PIC link|Their link/ }).first().click({ timeout: 8000 }); await wait(700); await shot('link-menu'); await item(/Copy link/).click(); await wait(1200)
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(e => 'no clipboard: ' + e.message)
    const link = (clip.match(/https:\/\/\S+/) ?? [])[0]; console.log('  the link:', link ? link.replace(/[0-9a-zA-Z_-]{12}$/, '…') : clip.slice(0, 100))
    if (!link) throw new Error('no link')
    const g = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }), p = await g.newPage()
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(3500); await p.screenshot({ path: `${out}/stranger.png` })
    console.log('  a stranger sees:', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 220))
    await page.getByRole('button', { name: /Send link|PIC link|Their link/ }).first().click(); await wait(700); await item(/Stop link/).click(); await wait(600); await item(/Stop link/).click(); await wait(3500); await shot('stopped-link')
    await p.goto(link, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2000); console.log('  stopped, a stranger sees:', (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 140)); await g.close()
  }],
  ['delete them', async () => {
    await mine(); await page.getByRole('button', { name: 'More', exact: true }).first().click({ timeout: 8000 }); await wait(700); await shot('menu'); await item(/Delete/).click(); await wait(900)
    if (await item(/Delete/).count()) await item(/Delete/).click(); await wait(9000); await shot('deleted'); console.log('  at', at())
    await go('/marketing/projects?tab=minutes'); console.log('  on the list still:', await page.getByText(NAME).count())
  }],
  ['sign out', async () => {
    await page.click('aside [title="Principal"]'); await wait(600); await page.click('text=Sign out'); await wait(700)
    await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
    for (let i = 0; i < 20; i++) { await wait(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
    console.log('  at', at())
  }],
]
for (const [i, [name, f]] of steps.entries()) {
  if (i && (i < from || i > last)) continue
  try { await f(); console.log(i, name, 'ok') } catch (e) { console.log(i, name, 'STOPPED:', e.message.split('\n')[0].slice(0, 240)); await shot('stopped').catch(() => {}); break }
}
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
await context.storageState({ path: `${out}/state.json` })
await browser.close()
