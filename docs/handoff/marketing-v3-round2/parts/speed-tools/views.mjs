// APP=… node views.mjs <principal|hr|finance|member> [phone] — the other views, for the numbers alone: what their menu asks ahead, once and at each
// write or refresh, and what they warm while nobody presses.
import { open, db, wait, tally, APP } from './lib.mjs'
const [view, face = 'pc'] = process.argv.slice(2)
const of = `view-${view}-${face}`
const role = view === 'member' ? 'revenue_member' : 'principal'
await db('/__who?of=' + of, { role })
const b = await open({ phone: face === 'phone', of, end: 110000 })
const p = b.page
if (view === 'hr' || view === 'finance') await b.context.addCookies([{ name: 'vp-view-as', value: view, url: APP, httpOnly: true, sameSite: 'Lax' }, { name: 'vp-view', value: view, url: APP, sameSite: 'Lax' }])
const PERM = new Set(['current_permissions', 'current_actions', 'current_sensitive_fields', 'current_tabs', 'my_sub_department_reach', 'users'])
let n = 0
const said = async what => {
  await wait(700)
  const a = b.asked.slice(n), d = await db('/__take?of=' + of); n = b.asked.length
  console.log(`${what.padEnd(34)} ahead ${String(a.filter(x => x.kind.startsWith('ahead')).length).padStart(3)} | whole pages ${a.filter(x => x.kind === 'page').map(x => x.path).join(' ') || '–'} | writes ${a.filter(x => x.kind === 'write').length} | reads ${d.length}, of permissions ${d.filter(x => PERM.has(x.what)).length}`)
}
try {
  await p.clock.install()
  await p.goto(APP + (view === 'member' ? '/member' : '/dashboard'), { waitUntil: 'load', timeout: 60000 })
  await wait(2500)
  console.log(view, face, p.url().replace(APP, ''), await p.title())
  const links = await p.evaluate(() => [...document.querySelectorAll('a[href^="/"]')].filter(a => { const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < innerHeight + 200 && r.bottom > -200 }).map(a => a.getAttribute('href')))
  console.log('links in view', links.length, 'pages', new Set(links).size)
  await said('open')
  await p.clock.runFor(8000); await said('8 s of nothing')
  if (view !== 'member') {
    // The same few pages, twice: they are one's usual ones then.
    const nav = [...new Set(links)].filter(h => !/dashboard|login|password|\?/.test(h)).slice(0, 5)
    for (const round of [1, 2]) for (const h of nav) { await p.evaluate(x => { const a = [...document.querySelectorAll(`a[href="${x}"]`)].find(a => a.getBoundingClientRect().width > 0) ?? document.querySelector(`a[href="${x}"]`); a?.click() }, h); await wait(900); await p.clock.runFor(6000); await said(`${round} ${h}`) }
    await p.evaluate(() => window.next?.router?.refresh?.()); await wait(1500); await p.clock.runFor(4000); await said('a refresh')
    const h = nav[0]; await p.evaluate(x => { const a = [...document.querySelectorAll('a[href="' + x + '"]')].find(a => a.getBoundingClientRect().width > 0) ?? document.querySelector('a[href="' + x + '"]'); a?.click() }, h); await wait(900); await p.clock.runFor(6000); await wait(1200); await said('then ' + h)
  }
  await p.screenshot({ path: `view-${view}-${face}.png` })
} catch (e) { console.log('stopped', e.message.split('\n')[0]); await p.screenshot({ path: `view-${view}-${face}.png` }).catch(() => {}) } finally { await b.close() }
