import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app'
const { browser, context, page } = await open({ end: 120000 })
await page.goto(base + '/login', { waitUntil: 'domcontentloaded' }); await page.waitForSelector('input[type="email"]'); await page.waitForTimeout(1500)
await page.fill('input[type="email"]', 'principal@venture.my'); await page.fill('input[type="password"]', process.env.VP_PW ?? '')
await Promise.all([page.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 45000 }), page.click('button[type="submit"]')])
await context.addCookies([{ name: 'vp-view-as', value: 'marketing', url: base, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: 'marketing', url: base, sameSite: 'Lax' }])
await page.route(u => u.href.startsWith(base), r => (r.request().method() === 'POST' ? r.abort() : r.fallback()))
await page.goto(base + '/marketing/performance/social', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000)
const said = await page.evaluate(() => [...document.querySelectorAll('[data-mv-room] [title]')].map(e => `${e.textContent.replace(/\s+/g, ' ').slice(0, 40)} ⇒ ${e.title.replace(/\s+/g, ' ').slice(0, 220)}`).filter(x => /permission|not |–|token|Meta/i.test(x)))
console.log([...new Set(said)].slice(0, 14).join('\n'))
await page.unroute(u => u.href.startsWith(base)).catch(() => {}); await page.unrouteAll()
await page.click('aside [title="Principal"]'); await page.waitForTimeout(600); await page.click('text=Sign out'); await page.waitForTimeout(700)
await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
for (let i = 0; i < 15; i++) { await page.waitForTimeout(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
console.log('after sign out:', page.url().replace(base, '')); await browser.close()
