import { open } from '../kit/pw.mjs'
import path from 'node:path'
for (const w of [860, 390]) { const { browser, page, errors } = await open({ w, h: 900 }); await page.goto('file:///' + path.resolve('report/marketing-v2-decide.html').replace(/\\/g, '/')); await page.waitForTimeout(500); await page.screenshot({ path: `report/x-decide-${w}.png`, fullPage: true }); console.log(w, await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), errors.length); await browser.close() }
