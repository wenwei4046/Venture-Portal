// Our own headless browser (the MCP one may be another session's).
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const require = createRequire(import.meta.url)
const core = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx/86170c4cd1c5da32/node_modules/playwright-core')
export const { chromium } = require(core)

// The Working Buddies render 3D in software here and one page left open takes ten cores: no 3D unless MV2_3D=1, and a
// browser nobody closed closes itself after `end` ms (three minutes).
export async function open({ w = 1440, h = 900, state, scale = 1, touch = false, end = 180000 } = {}) {
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', ...(process.env.MV2_3D ? [] : ['--disable-3d-apis']), '--force-color-profile=srgb'] })
  const stop = setTimeout(() => browser.close().catch(() => {}), end)
  stop.unref()
  browser.on('disconnected', () => clearTimeout(stop))
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, storageState: state, hasTouch: touch, timezoneId: 'Asia/Kuala_Lumpur', locale: 'en-MY' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push('pageerror ' + e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 300)) })
  return { browser, context, page, errors }
}
