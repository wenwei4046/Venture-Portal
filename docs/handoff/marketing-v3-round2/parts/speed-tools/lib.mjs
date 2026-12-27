// The browser for the measure: signed in at the stand-in, every `_rsc` request and every write noted with what kind it is.
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
const require = createRequire(import.meta.url)
const core = path.join(os.homedir(), 'AppData/Local/npm-cache/_npx/86170c4cd1c5da32/node_modules/playwright-core')
export const { chromium } = require(core)
export const APP = process.env.APP ?? 'http://localhost:3287'
export const DB = 'http://localhost:8165'
export const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'
export const db = async (p, v) => (await fetch(DB + p, v === undefined ? {} : { method: 'POST', body: JSON.stringify(v) })).json()

/** The session's cookies as the app's own client keeps them (`base64-`, in pieces of 3180). */
export async function cookies(of = 'one') {
  const s = await db('/__session?of=' + of)
  const v = 'base64-' + Buffer.from(JSON.stringify(s)).toString('base64url')
  const one = (name, value) => ({ name, value, url: APP, sameSite: 'Lax' })
  if (encodeURIComponent(v).length <= 3180) return [one('sb-localhost-auth-token', v)]
  return v.match(/.{1,3180}/g).map((x, i) => one(`sb-localhost-auth-token.${i}`, x))
}
/** What a request to the app is: by its own headers. */
export function kindOf(r) {
  const h = r.headers(), u = new URL(r.url())
  if (u.origin !== APP) return null
  if (r.method() === 'POST' && h['next-action']) return 'write'
  if (!u.searchParams.has('_rsc')) return r.resourceType() === 'document' ? 'document' : null
  if (h['next-router-segment-prefetch']) return h['next-router-segment-prefetch'] === '/_tree' ? 'ahead: tree' : 'ahead: segment'
  if (h['next-router-prefetch'] === '1') return 'ahead: up to loading'
  if (h['next-router-prefetch']) return 'ahead: ' + h['next-router-prefetch']
  return 'page'
}
export async function open({ phone = false, w = phone ? 390 : 1440, h = phone ? 844 : 900, end = 1000 * 60 * 40, js = '', of = 'one' } = {}) {
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--disable-3d-apis', '--force-color-profile=srgb', '--disable-background-timer-throttling'] })
  const stop = setTimeout(() => browser.close().catch(() => {}), end)
  stop.unref()
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: phone, isMobile: phone, timezoneId: 'Asia/Kuala_Lumpur', locale: 'en-MY', ...(phone ? { userAgent: PHONE } : {}) })
  await context.addCookies(await cookies(of))
  const page = await context.newPage()
  if (js) await page.addInitScript(js)
  const asked = [], errors = []
  page.on('pageerror', e => errors.push('pageerror ' + e.message.slice(0, 200)))
  page.on('console', m => { if (m.type() === 'error') errors.push('console ' + m.text().slice(0, 200)) })
  page.on('request', r => { const kind = kindOf(r); if (kind) asked.push({ t: Date.now(), kind, path: new URL(r.url()).pathname + (new URL(r.url()).search.replace(/[?&]_rsc=[^&]*/, '') || ''), state: r.headers()['next-router-state-tree'] ? 1 : 0, r }) })
  return { browser, context, page, asked, errors, close: async () => { clearTimeout(stop); await browser.close().catch(() => {}) } }
}
export const wait = ms => new Promise(go => setTimeout(go, ms))
export const tally = l => Object.fromEntries([...l.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map())].sort((a, b) => b[1] - a[1]))
