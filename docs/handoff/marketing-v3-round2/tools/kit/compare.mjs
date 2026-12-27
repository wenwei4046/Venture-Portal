// Design beside what was built, captioned: node compare.mjs out.png width "caption|design.png|ours.png" …
import fs from 'node:fs'
import { open } from './pw.mjs'
const [out, w, ...rows] = process.argv.slice(2)
const size = f => { const d = fs.readFileSync(f); return [d.readUInt32BE(16), d.readUInt32BE(20)] }
const list = rows.map(r => { const [cap, a, b] = r.split('|'); return { cap, a, b, h: Math.max(...[a, b].map(f => { const [x, y] = size(f); return Math.round(y * +w / x) })) } })
const H = list.reduce((n, r) => n + r.h + 58, 12)
const { browser, page } = await open({ w: 2 * +w + 36, h: H })
const img = f => `<img src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}" style="width:${w}px;display:block;border-radius:10px">`
await page.setContent(`<body style="margin:0;background:#4b4742;font:600 17px 'Microsoft YaHei',sans-serif;color:#fff;padding:12px;box-sizing:border-box">${list.map(r => `
  <div style="display:grid;grid-template-columns:repeat(2,${w}px);gap:0 12px;margin-bottom:12px"><div style="height:34px;line-height:34px">${r.cap} · 设计图</div><div style="height:34px;line-height:34px">${r.cap} · 做好的</div>${img(r.a)}${img(r.b)}</div>`).join('')}`)
await page.waitForTimeout(500)
await page.screenshot({ path: out, fullPage: true })
await browser.close()
