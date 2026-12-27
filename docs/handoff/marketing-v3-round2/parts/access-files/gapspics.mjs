import { open } from 'file:///C:/Users/wenwe/AppData/Local/Temp/claude/s/588346841296/scratchpad/kit/pw.mjs'
const base = 'http://localhost:3187'
const { browser, page, errors } = await open({ w: 1440, h: 900, end: 110000 })
const shots = process.argv.slice(2).map(x => x.split(':')) // page:how:width[:list]
try {
  for (const [name, how, w, view] of shots) {
    await page.setViewportSize({ width: +w, height: +w < 500 ? 844 : 900 })
    await page.goto(`${base}/zz-sample?page=${name}&how=${how}${+w < 500 ? '&phone=1' : ''}${view ? `&view=${view}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 80000 })
    await page.locator('[data-mv-scroll]').first().waitFor({ state: 'attached', timeout: 30000 })
    await page.waitForTimeout(1200)
    if (view) await page.getByRole('button', { name: 'Compare' }).click().catch(() => {})
    await page.screenshot({ path: `pics/gap-${name}-${how}-${w}${view ? '-' + view : ''}.png` })
    const wide = await page.evaluate(() => { const s = [...document.querySelectorAll('[data-mv-scroll]')].pop(); return s.scrollWidth - s.clientWidth })
    console.log(name, how, w, 'over the edge:', wide)
  }
} finally { await browser.close() }
console.log(errors.filter(e => !/favicon|nordvpn|WebGL|ERR_|Failed to load/i.test(e)).slice(0, 6).join('\n') || 'no errors')
