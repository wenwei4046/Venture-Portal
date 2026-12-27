// Pictures of one check on one sheet: node sheet.mjs <out.png> <width of each> <file…>
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const [out, w, ...files] = process.argv.slice(2)
const { browser, page } = await open({ w: Math.min(1840, files.length * (+w + 10) + 10), h: 600 })
try {
  await page.setContent(`<body style="margin:0;background:#555;font:600 12px sans-serif;color:#fff;padding:5px;display:flex;flex-wrap:wrap;gap:10px">${files.map(f => { const d = fs.readFileSync(f), x = d.readUInt32BE(16); const ww = x < 700 ? Math.round(+w * .42) : +w; return `<div><div style="height:18px">${f.split(/[\\/]/).pop()}</div><img width="${ww}" src="data:image/png;base64,${d.toString('base64')}"></div>` }).join('')}`)
  await page.waitForTimeout(400); await page.screenshot({ path: out, fullPage: true })
} finally { await browser.close() }
