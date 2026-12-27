// The live pages on one picture: node x-album.mjs desktop | phone
import fs from 'node:fs'
import { open } from '../kit/pw.mjs'
const which = process.argv[2]
const D = [['01-space', 'My Space'], ['02-home', 'My Space › Home'], ['03-work', 'Work List'], ['04-task', '一个 task'], ['05-new', 'New Task'], ['06-calendar', 'Calendar'], ['07-claim', 'Claim'], ['08-overview', 'Performance › Overview'], ['09-ads', 'Performance › Ads'], ['10-library', 'Library'], ['11-product', 'Product'], ['12-story', 'Product › 2392'], ['13-tracking', 'Tracking Dashboard'], ['14-workflow', 'Builder › Workflow'], ['15-packs', 'Builder › Product'], ['16-minutes', 'Builder › Minutes'], ['17-billing', 'Billing'], ['20-goods', 'Performance › Products'], ['21-social', 'Performance › Social Media'], ['19-pool', 'Pool']]
const P = [['start', 'Tasks'], ['projects', 'Projects'], ['task', '一个 task'], ['plus', '＋'], ['space', 'Space'], ['more', 'More'], ['calendar', 'Calendar'], ['claim', 'Claim'], ['library', 'Library'], ['product', 'Product'], ['tracking', 'Tracking'], ['builder', 'Workflow'], ['packs', 'Product 模板'], ['minutes', 'Minutes 模板'], ['billing', 'Billing'], ['perf', 'Performance']]
const list = which === 'phone' ? P.map(([f, n]) => [`prod/15/${f}.png`, n]) : D.map(([f, n]) => [`prod/final/${f}-1440.png`, n])
const w = which === 'phone' ? 212 : 590
const { browser, page } = await open({ w: 1840, h: 700 })
try {
  await page.setContent(`<body style="margin:0;background:#efe8de;font:600 17px Inter,'Microsoft YaHei',sans-serif;color:#1d1d1f;padding:16px;display:flex;flex-wrap:wrap;gap:16px 14px">${list.filter(([f]) => fs.existsSync(f)).map(([f, n]) => `<div><div style="height:28px">${n}</div><img width="${w}" style="border-radius:14px;box-shadow:0 2px 10px rgb(0 0 0/.12);display:block" src="data:image/png;base64,${fs.readFileSync(f).toString('base64')}"></div>`).join('')}`)
  await page.waitForTimeout(900); await page.screenshot({ path: `report/marketing-v2-${which}.png`, fullPage: true })
} finally { await browser.close() }
console.log(which, list.filter(([f]) => !fs.existsSync(f)).map(x => x[0]).join(' ') || 'all there')
