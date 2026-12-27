// VP_PW=… MV2_PORT=… node login.mjs — signs principal@ in on localhost in Marketing's view; keeps the session in ./state-mkt.json (each builder its own: a session shared by two is lost for both)
import { open } from './pw.mjs'
const base = `http://localhost:${process.env.MV2_PORT}`
const { browser, context, page } = await open()
await page.goto(base + '/login', { waitUntil: 'load', timeout: 120000 })
await page.waitForSelector('input[type="email"]'); await page.waitForTimeout(1500)
await page.fill('input[type="email"]', 'principal@venture.my')
await page.fill('input[type="password"]', process.env.VP_PW ?? '')
await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 90000, waitUntil: 'commit' }), page.click('button[type="submit"]')])
await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
await context.storageState({ path: 'state-mkt.json' })
console.log('in:', page.url())
await browser.close()
