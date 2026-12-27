import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { isPhone, mktAppPlace, mktOpenPlace, opensFinApp, opensHrApp, opensHrAppOnPhone, opensLeadAppOnPhone, opensMktApp, startPlace, itSupportPlace, itSupportApp, wearsMktShell } from './one-app'

// ONE app for everybody (2026-10-11 — the user: "他们都是一个 app … 我要的就是 portal app").

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0',
  whatsappAndroid: 'Mozilla/5.0 (Linux; Android 13; RMX3630 Build/TP1A.220905.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/129.0.6668.81 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
  ipadDesktopMode: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  ipadMobileMode: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
}

describe('a phone', () => {
  it('is an iPhone, or an Android that says Mobile — in any browser, the in-app ones too', () => {
    for (const ua of [UA.iphone, UA.androidChrome, UA.samsung, UA.firefoxAndroid, UA.whatsappAndroid]) expect(isPhone(ua)).toBe(true)
  })
  it('is not a tablet, nor a computer, nor a request that says nothing', () => {
    for (const ua of [UA.androidTablet, UA.ipadDesktopMode, UA.ipadMobileMode, UA.windowsChrome, '', null, undefined]) expect(isPhone(ua)).toBe(false)
  })
})

describe('which face of the app opens on a phone', () => {
  const hr = { role: 'hr', permissions: ['hiring', 'documentation', 'member_requests_manage'] }
  it('HR’s view: the HR app', () => {
    expect(opensHrAppOnPhone(hr)).toBe(true)
  })
  it('an account on its title’s template with one of HR’s own areas: the HR app', () => {
    expect(opensHrAppOnPhone({ role: 'staff', permissions: ['documentation'] })).toBe(true)
    expect(opensHrAppOnPhone({ role: 'staff', permissions: ['treasury'] })).toBe(false)
  })
  it('HR’s view with none of them: the portal stays (the HR app would send them back — no loop)', () => {
    expect(opensHrApp({ permissions: ['team'] })).toBe(false)
    expect(opensHrAppOnPhone({ role: 'hr', permissions: ['team'] })).toBe(false)
  })
  it('the Principal’s and Finance’s views: not the HR app (Finance’s opens the Finance app)', () => {
    expect(opensHrAppOnPhone({ role: 'principal', permissions: ['hiring', 'documentation'] })).toBe(false)
    expect(opensHrAppOnPhone({ role: 'finance', permissions: ['treasury'] })).toBe(false)
  })
  it('nobody signed in: nothing', () => {
    expect(opensHrAppOnPhone(null)).toBe(false)
  })
})

describe('the start (`/`)', () => {
  const hr = { role: 'hr', permissions: ['hiring', 'documentation'] }
  const fin = { role: 'finance', permissions: [] }
  const rev = { role: 'revenue_member', permissions: [] }
  it('sends each face where it opens', () => {
    expect(startPlace(rev, true)).toBe('/member')
    expect(startPlace(hr, true)).toBe('/hr-app')
    expect(startPlace(fin, true)).toBe('/fin-app')
    expect(startPlace(hr, false)).toBe('/dashboard')
    expect(startPlace(fin, false)).toBe('/dashboard')
    expect(startPlace(null, true)).toBe('/dashboard')
  })
  it('carries a tapped notice about one’s own request on to Me (2026-10-17)', () => {
    expect(startPlace(hr, true, 'r 1')).toBe('/hr-app?open=me:r%201')
    expect(startPlace(fin, true, 'r1')).toBe('/fin-app/profile?open=me:r1')
    expect(startPlace({ role: 'principal', permissions: ['view_switch'] }, true, 'r1')).toBe('/fin-app/profile?open=me:r1')
    expect(startPlace(fin, false, 'r1')).toBe('/dashboard?open=me:r1')
    // The Revenue app has no Me.
    expect(startPlace(rev, true, 'r1')).toBe('/member')
  })
})

// The Marketing app (2026-11-28): Marketing's view on a phone. Since 2026-12-27 (Marketing View v2, note 18) it is Marketing's own
// pages at their own addresses, in the app's frame; /mkt-app only leads there.
describe('the Marketing app', () => {
  const lens = { role: 'marketing', permissions: ['marketing'] }
  const staff = { role: 'staff', permissions: ['marketing'], tabs: ['mkt.overview.view', 'mkt.projects.view'] }
  it('opens for whoever wears Marketing’s view and holds Marketing — the Principal’s lens or a Marketing template', () => {
    expect(opensMktApp(lens)).toBe(true)
    expect(opensMktApp(staff)).toBe(true)
    // Marketing's tabs without the key: nothing of it would open.
    expect(opensMktApp({ ...staff, permissions: [] })).toBe(false)
    // The key without Marketing's view (Ultimate full access keeps the Principal's own view).
    expect(opensMktApp({ role: 'principal', permissions: ['marketing', 'view_switch'] })).toBe(false)
    for (const role of ['hr', 'finance', 'revenue_member']) expect(opensMktApp({ role, permissions: ['marketing'] })).toBe(false)
    expect(opensMktApp({ role: 'staff', permissions: ['marketing'], tabs: ['dept.my_claims.view'] })).toBe(false)
    expect(opensMktApp(null)).toBe(false)
  })
  it('is where the start sends them on a phone — ahead of the HR app, whose areas a template could also hold', () => {
    expect(startPlace(lens, true)).toBe('/marketing')
    expect(startPlace(staff, true)).toBe('/marketing')
    expect(startPlace({ ...staff, permissions: ['marketing', 'documentation'] }, true)).toBe('/marketing')
    expect(startPlace(staff, true, 'r 1')).toBe('/marketing?open=me:r%201')
    expect(startPlace(staff, false)).toBe('/dashboard')
  })
  it('opens a tapped Marketing push on its page, which on a phone is the app’s', () => {
    expect(mktOpenPlace({ k: 'mkt', id: 'TSK-CAR-2611-004' })).toBe('/marketing/projects/TSK-CAR-2611-004')
    expect(mktOpenPlace({ k: 'claim', id: 'p 1' })).toBe('/claims?open=p%201')
    // A comment (2026-12-27): its page with its conversation open — a campaign has a page of its own.
    expect([mktOpenPlace({ k: 'mkt', id: 'TSK-1', talk: 't1' }), mktOpenPlace({ k: 'mkt', id: 'CMP-1', talk: 't1' })]).toEqual(['/marketing/projects/TSK-1#talk-t1', '/marketing/campaigns/CMP-1#talk-t1'])
    // One's name in the team's chat: that chat.
    expect([mktOpenPlace({ k: 'mkt', id: 'chat' }), mktAppPlace(staff, { k: 'task', id: 'chat' })]).toEqual(['/marketing?chat=team', '/marketing?chat=team'])
  })
  it('/mkt-app, still named by a notice on a lock screen and by a page kept open, leads to the page it meant', () => {
    expect(mktAppPlace(staff, null)).toBe('/marketing')
    expect(mktAppPlace(staff, { k: 'task', id: 'TSK-CAR-2611-004' })).toBe('/marketing/projects/TSK-CAR-2611-004')
    expect(mktAppPlace(staff, { k: 'task', id: 'TSK-1' }, 't1')).toBe('/marketing/projects/TSK-1#talk-t1')
    expect(mktAppPlace(staff, { k: 'claim', id: 'p1' })).toBe('/claims?open=p1')
    expect(mktAppPlace(staff, { k: 'me', id: 'r 1' })).toBe('/marketing?open=me:r%201')
    expect(mktAppPlace({ role: 'hr', permissions: ['documentation'] }, { k: 'task', id: 'TSK-1' })).toBe('/dashboard')
    expect(mktAppPlace(null, null)).toBe('/dashboard')
  })
  it('Marketing’s shell stands round their pages on a computer and on a phone; without the key a phone keeps the portal’s', () => {
    expect([wearsMktShell(staff, false), wearsMktShell(staff, true), wearsMktShell(lens, true)]).toEqual([true, true, true])
    expect([wearsMktShell({ ...staff, permissions: [] }, false), wearsMktShell({ ...staff, permissions: [] }, true)]).toEqual([true, false])
    expect([wearsMktShell({ role: 'hr', permissions: ['marketing'] }, true), wearsMktShell(null, true)]).toEqual([false, false])
  })
})

describe('a tapped IT support notification', () => {
  it('labels desktop requests by the view that submitted them', () => {
    expect(itSupportApp({ role: 'hr' })).toBe('hr')
    expect(itSupportApp({ role: 'finance' })).toBe('finance')
    expect(itSupportApp({ role: 'principal' })).toBe('portal')
  })
  it('keeps the request in HR, Finance or Revenue on a phone and uses the portal on desktop', () => {
    const hr = { role: 'hr', permissions: ['documentation'] }
    const finance = { role: 'finance', permissions: ['treasury'] }
    expect(itSupportPlace(hr, true, 'r 1')).toBe('/hr-app?open=it:r%201')
    expect(itSupportPlace(finance, true, 'r1')).toBe('/fin-app/it-support?it=r1')
    expect(itSupportPlace({ role: 'principal', permissions: ['view_switch'] }, true, 'r1')).toBe('/fin-app/it-support?it=r1')
    expect(itSupportPlace(hr, false, 'r1')).toBe('/it-support?it=r1')
    expect(itSupportPlace(finance, false, 'r1')).toBe('/it-support?it=r1')
    expect(itSupportPlace({ role: 'revenue_member', permissions: [] }, true, 'r1')).toBe('/member?page=account&view=it&it=r1')
  })
})

describe('the Finance app (2026-10-15, the Finance revamp v2’s phone)', () => {
  it('opens for Finance’s view — the finance kind, or the Principal’s Finance lens — and nobody else', () => {
    expect(opensFinApp({ role: 'finance' })).toBe(true)
    for (const role of ['principal', 'hr', 'staff', 'revenue_member']) expect(opensFinApp({ role })).toBe(false)
    expect(opensFinApp(null)).toBe(false)
    // The Principal's own view (2026-10-17): "the mobile use the same view with finance app … just add on then
    // tab for approval tab" — for an account that may switch views.
    expect(opensFinApp({ role: 'principal', permissions: ['view_switch'] })).toBe(true)
    expect(opensFinApp({ role: 'hr', permissions: ['view_switch'] })).toBe(false)
  })
})

describe('Lead View on a phone (2026-11-28, docs/design_handoff_lead_view_phone)', () => {
  // Customer Service: Lead View held, no Overview (no Treasury · View, no HR Costing · View) — the dashboard sends
  // them to /leads on a computer.
  type Scope = 'own' | 'dept' | 'all'
  const cells = (more: Record<string, Scope> = {}): Record<string, Scope> => ({ 'leads.view': 'all', 'leads.create': 'all', ...more })
  const cs = { role: 'staff', permissions: ['leads'], actions: cells() }
  it('opens for whoever Lead View is home to', () => {
    expect(opensLeadAppOnPhone(cs)).toBe(true)
    expect(startPlace(cs, true)).toBe('/lead-app')
    expect(startPlace(cs, false)).toBe('/dashboard')
  })
  it('not for an account with an Overview of its own, nor one without Lead View', () => {
    expect(opensLeadAppOnPhone({ ...cs, permissions: ['leads', 'treasury'], actions: cells({ 'treasury.view': 'all' }) })).toBe(false)
    expect(opensLeadAppOnPhone({ ...cs, permissions: ['leads', 'hr_costing'], actions: cells({ 'hr_costing.view': 'all' }) })).toBe(false)
    expect(opensLeadAppOnPhone({ role: 'staff', permissions: ['team'], actions: {} })).toBe(false)
    expect(opensLeadAppOnPhone(null)).toBe(false)
  })
  it('HR’s and Finance’s faces first; a notice about one’s own request keeps the portal’s Me', () => {
    expect(startPlace({ ...cs, permissions: ['leads', 'hiring'], role: 'hr' }, true)).toBe('/hr-app')
    expect(startPlace(cs, true, 'r1')).toBe('/dashboard?open=me:r1')
  })
  it('every Lead View page on a phone opens it, and so does picking Lead View in a switcher', () => {
    const ROOT = process.cwd()
    const layout = readFileSync(resolve(ROOT, 'src/app/(portal)/leads/layout.tsx'), 'utf8')
    expect(layout).toMatch(/if \(isPhone\(\(await headers\(\)\)\.get\('user-agent'\)\)\) redirect\('\/lead-app'\)/)
    const switcher = readFileSync(resolve(ROOT, 'src/components/layout/view-as-actions.ts'), 'utf8')
    expect(switcher).toMatch(/if \(target === 'lead'\) redirect\(isPhone\(\(await headers\(\)\)\.get\('user-agent'\)\) \? '\/lead-app' : '\/leads'\)/)
  })
})

describe('one install', () => {
  const ROOT = process.cwd()
  it('is the only web app manifest, and nothing swaps in another', () => {
    expect(readdirSync(resolve(ROOT, 'public')).filter(f => f.endsWith('.webmanifest'))).toEqual(['manifest.webmanifest'])
    const walk = (dir: string): string[] => readdirSync(dir).flatMap(name => {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) return walk(path)
      return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : []
    })
    // Any manifest named in code, but the one app's own.
    const swaps = walk(resolve(ROOT, 'src')).filter(f =>
      [...readFileSync(f, 'utf8').matchAll(/['"`]([^'"`\s]*\.webmanifest)['"`]/g)].some(m => m[1] !== '/manifest.webmanifest'))
    expect(swaps).toEqual([])
  })
  it('opens the right face from its start: `/` and every portal page send HR’s view on a phone to the HR app', () => {
    const home = readFileSync(resolve(ROOT, 'src/app/page.tsx'), 'utf8')
    const portal = readFileSync(resolve(ROOT, 'src/app/(portal)/layout.tsx'), 'utf8')
    // `/` goes where startPlace says (the start, above — 2026-10-17, with a tapped notice's `open=me:` carried on).
    expect(home).toMatch(/redirect\(startPlace\(user, isPhone\(\(await headers\(\)\)\.get\('user-agent'\)\), /)
    // Finance's view on a phone (2026-10-16): the Finance app, from `/` and from every portal page.
    expect(portal).toMatch(/if \(opensFinApp\(user\) && phone && !mktApp\) redirect\('\/fin-app'\)/)
    // The portal reads the phone once (2026-10-14): the HR app's redirect, and Finance's shell kept off a phone.
    expect(portal).toMatch(/const phone = isPhone\(\(await headers\(\)\)\.get\('user-agent'\)\)/)
    expect(portal).toMatch(/if \(opensHrAppOnPhone\(user\) && phone && !mktApp\) redirect\('\/hr-app'\)/)
    // Marketing's view on a phone (2026-12-27): its own pages are the Marketing app, so nobody in it is sent away — asked before both.
    expect(portal).toMatch(/const mktApp = phone && opensMktApp\(user\)/)
    // …and a tapped Marketing push goes through the start to its task or request (lib/push/notices.ts › pushUrl).
    expect(home).toMatch(/redirect\(mktOpenPlace\(\{ k: target\.k, id: target\.id, talk: /)
  })
})
