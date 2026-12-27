import { open } from '../kit/pw.mjs'
const { browser, page, errors } = await open({ w: 390, h: 844, touch: true, end: 60000 })
for (const u of ['/t/mzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz', '/t/0123456789abcdef0123456789abcdef']) {
  const r = await page.goto('https://venture-portal-chi.vercel.app' + u, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500)
  console.log(u.slice(0, 8) + '…', r.status(), '|', (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').slice(0, 160))
}
await page.screenshot({ path: 'prod/7/try/stranger.png' })
console.log('errors:', errors.filter(e => !/favicon|nordvpn|Failed to load/i.test(e)).slice(0, 3).join(' | ') || 'none')
await browser.close()
