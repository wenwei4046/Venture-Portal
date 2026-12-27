// Phone pictures side by side: node x-sheet.mjs <out> <width> <files…>
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const [out, w, ...files] = process.argv.slice(2)
const { browser, page } = await open({ w: 1840, h: 600 })
try {
  await page.setContent(`<body style="margin:0;background:#4b4742;font:600 13px Inter,sans-serif;color:#fff;padding:8px;display:flex;flex-wrap:wrap;gap:10px">${files.map(f => `<div><div style="height:20px">${f.split(/[\\/]/).pop().replace('.png', '')}</div><img width="${w}" style="border-radius:12px" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></div>`).join('')}`)
  await page.waitForTimeout(600); await page.screenshot({ path: out, fullPage: true })
} finally { await browser.close() }
