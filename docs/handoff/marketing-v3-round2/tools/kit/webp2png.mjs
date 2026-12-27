// A .webp of the handoff as .png: node webp2png.mjs <in.webp> <out.png> [w] [h]
import fs from 'node:fs'
import { open } from './pw.mjs'
const [src, out, w = '1440', h = '900'] = process.argv.slice(2)
const { browser, page } = await open({ w: +w, h: +h })
await page.setContent(`<body style="margin:0"><img src="data:image/webp;base64,${fs.readFileSync(src).toString('base64')}" style="display:block;width:${w}px">`)
await page.waitForTimeout(300)
await page.screenshot({ path: out })
await browser.close()
