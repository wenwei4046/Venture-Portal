// How long a click on "Overview" shows nothing, from Social Media, while something else is still on its way.
import { open } from 'file:///C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/kit/pw.mjs'
const at = 'http://localhost:4177'
const { browser, context } = await open({ end: 110000 })
const say = (what, x) => console.log(what.padEnd(58), JSON.stringify(x))
async function run(what, before, { hover = false, link = '#overview' } = {}) {
  const page = await context.newPage()
  await page.goto(at + '/perf/social', { waitUntil: 'networkidle' })
  await page.waitForSelector('#is-social')
  await before(page)
  if (hover) { await page.hover(link); await page.waitForTimeout(400) }
  // The first moment anything of the page that was clicked on is there: its address, its skeleton or itself.
  const got = await page.evaluate(sel => new Promise(done => {
    const t0 = performance.now(), out = {}
    const look = () => {
      const now = Math.round(performance.now() - t0)
      if (out.address === undefined && !location.pathname.endsWith('/social')) out.address = now
      if (out.shown === undefined && !document.querySelector('#is-social')) out.shown = now
      if (out.whole === undefined && document.querySelector('#late') && document.querySelector('#is-overview')) out.whole = now
      if ((out.address !== undefined && out.shown !== undefined) || now > 14000) return done(out)
      requestAnimationFrame(look)
    }
    document.querySelector(sel).click()
    look()
  }), link)
  say(what, got)
  await page.close()
}
await run('nothing else going on', async () => {})
await run('pointed at first (its warm-up is still on its way)', async () => {}, { hover: true })
await run('Read again pressed 0.3 s before (an action that waits 6 s)', async p => { await p.click('#again'); await p.waitForTimeout(300) })
await run('the same action, not inside a transition', async p => { await p.click('#plain'); await p.waitForTimeout(300) })
await run('router.refresh() just before', async p => { await p.click('#refresh'); await p.waitForTimeout(50) })
await run('another page asked for just before', async p => { await p.click('#days'); await p.waitForTimeout(300) })
await browser.close()
