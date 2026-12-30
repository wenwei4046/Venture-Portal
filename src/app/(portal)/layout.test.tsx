import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import ToLogin from '@/components/layout/ToLogin'
import { withActions } from '@/test/with-actions'

// 2026-10-09 — Dept Pool lists each department for whoever reads them all;
// the departments added since (IT, Revenue Department) come from the registry
// the request has already primed, so the sidebar knows them without a read.

const mocks = vi.hoisted(() => ({
  requireAuth: vi.fn(),
  listSubDepartments: vi.fn(),
  REGISTRY: [
    { id: 'mk', name: 'Marketing', segmentKey: 'marketing', poolGlCode: '1030', billingModeKey: 'marketing_project', isInternal: false },
    { id: 'it', name: 'IT', segmentKey: 'it', poolGlCode: '1100', billingModeKey: 'it_attribution', isInternal: false },
    { id: 'rd', name: 'Revenue Department', segmentKey: 'revenue_department', poolGlCode: '1090', billingModeKey: 'revenue_department_attribution', isInternal: false },
  ],
}))
vi.mock('@/lib/auth', () => ({ requirePage: async () => undefined, requireAuth: mocks.requireAuth, getUser: mocks.requireAuth }))
vi.mock('./revenue/_lib/sub-departments', () => ({ listSubDepartments: mocks.listSubDepartments }))
vi.mock('@/lib/dept-registry', async (orig) => ({ ...(await orig<object>()), primedRegistryRows: () => mocks.REGISTRY }))
vi.mock('@/components/layout/PortalFrame', () => ({ default: () => null }))
const nav = vi.hoisted(() => ({ redirect: vi.fn() }))
vi.mock('next/navigation', () => ({ redirect: nav.redirect }))
// The fold of HR's sidebar and the Revenue sub-department last picked are cookies (2026-10-10);
// whether it is a phone is the browser's own words (2026-10-14: Finance's shell is the computer's).
const jar = vi.hoisted(() => ({ values: {} as Record<string, string>, ua: '', action: null as string | null }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (k: string) => (k in jar.values ? { value: jar.values[k] } : undefined) }),
  headers: async () => ({ get: (k: string) => (k === 'user-agent' ? jar.ua : k === 'next-action' ? jar.action : null) }),
}))
// Whether the login is a person's own (2026-10-12): the database's answer, read beside the nav.
const login = vi.hoisted(() => ({ personal: false, own: vi.fn() }))
vi.mock('@/lib/account/personal-login', () => ({ loginIsPersonal: async () => login.personal }))
// What they want to be called (2026-12-28): asked for Marketing's shell alone.
vi.mock('@/lib/marketing/own-name', () => ({ readOwnName: login.own }))

import PortalLayout, { generateViewport } from './layout'

type FrameProps = {
  user: { id: string; personalLogin?: boolean; called?: string }
  navData: { revenueSubDepts: unknown[]; revenueSub?: string | null; deptPoolDepts?: Array<{ label: string }> }
  hrNavCollapsed?: boolean
  mktLook?: { size: string }
  phone?: boolean
  wrote?: boolean
}
const frameFor = async () => ((await PortalLayout({ children: null })) as ReactElement<FrameProps>).props
const navDataFor = async () => ((await PortalLayout({ children: null })) as ReactElement<FrameProps>).props.navData

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listSubDepartments.mockResolvedValue([{ slug: 'fair', name: 'Fair' }])
  login.personal = false
  login.own.mockResolvedValue({ called: 'YEE MUN', preferred: null })
})

describe('the account the shell is drawn for', () => {
  it('marks a personal login, so Admin lists Change password; a shared one stays unmarked (2026-10-12)', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'carrie', role: 'finance', permissions: ['treasury'] }))
    expect((await frameFor()).user.personalLogin).toBeUndefined()
    login.personal = true
    expect((await frameFor()).user).toMatchObject({ id: 'carrie', personalLogin: true })
  })

  // Loo, 28 Dec 2026 (B10): "我的名字有三种写法 … 请统一". The menu was the one that wrote the whole of it.
  it('Marketing’s menu is handed what they want to be called, when People says so; nobody else’s asks', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'm', role: 'marketing', permissions: ['marketing'] }))
    expect((await frameFor()).user.called).toBeUndefined()
    login.own.mockResolvedValue({ called: 'Loo', preferred: 'Loo' })
    expect((await frameFor()).user).toMatchObject({ id: 'm', called: 'Loo' })
    login.own.mockClear()
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'carrie', role: 'finance', permissions: ['treasury'] }))
    expect((await frameFor()).user.called).toBeUndefined()
    expect(login.own).not.toHaveBeenCalled()
  })
})

// Loo, 28 Dec 2026 (B13): the server draws a layout without its address, so the browser goes to the sign-in, with the page that was asked for.
describe('nobody is signed in', () => {
  it('nothing of the portal is read or drawn: only the way to the sign-in', async () => {
    mocks.requireAuth.mockResolvedValue(null)
    const drawn = (await PortalLayout({ children: 'a page of somebody’s money' })) as ReactElement
    expect([drawn.type, JSON.stringify(drawn.props), mocks.listSubDepartments.mock.calls.length]).toEqual([ToLogin, '{}', 0])
  })
})

// 27 Dec 2026: Marketing's shell asks its counts again after a write, never because the page only read itself again (components/mkt/shell/pulse.ts).
// Which of the two it was the browser cannot tell once both are on their way; the request can.
describe('drawn again', () => {
  it('with a Server Action’s answer it says that somebody wrote; asked for again it does not', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'm', role: 'staff', permissions: ['marketing'] }))
    expect((await frameFor()).wrote).toBe(false)
    jar.action = '7f0a'
    expect((await frameFor()).wrote).toBe(true)
    jar.action = null
  })
})

// 27 Dec 2026, the review of the Marketing app: the phone's bar opened in the portal's sand, near black in the dark, until the script ran.
describe('the phone’s own bar', () => {
  const PHONE = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'
  it('has the ground of Marketing’s look over the Marketing app, from the server on; every other page keeps the root’s', async () => {
    const ground = /--mv-ground: (\d+) (\d+) (\d+)/.exec(readFileSync('src/app/globals.css', 'utf8'))!.slice(1).map(n => Number(n).toString(16).padStart(2, '0')).join('')
    // The app leaves its mark on the phone it stands on (MktShell.tsx).
    jar.values = { 'vp-mkt-app': '1' }
    jar.ua = PHONE
    expect(await generateViewport()).toEqual({ themeColor: `#${ground}` })
    jar.ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
    expect(await generateViewport()).toEqual({})
    jar.ua = PHONE
    jar.values = {}
    expect(await generateViewport()).toEqual({})
    // Next asks for it with every page it fetches ahead: the account — seven reads — is never asked for it (2026-12-27).
    expect(mocks.requireAuth).not.toHaveBeenCalled()
    jar.ua = ''
  })
})

describe('the sidebar’s data', () => {
  it('hands Dept Pool every department, the added ones included, to whoever reads them all', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'f', role: 'finance', permissions: ['dept_pool', 'reports', 'dept_reports'] }))
    const data = await navDataFor()
    expect(data.deptPoolDepts?.map((d) => d.label)).toEqual(['Venture', 'Marketing', 'Finance', 'HR', 'Director Office', 'Director', 'IT', 'Revenue Department'])
  })

  it('keeps the Revenue sub-departments beside them', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'p', role: 'principal', permissions: ['dept_pool', 'reports', 'dept_reports', 'revenue'] }))
    const data = await navDataFor()
    expect(data.revenueSubDepts).toEqual([{ slug: 'fair', name: 'Fair' }])
    expect(data.revenueSub).toBe('fair')
    expect(data.deptPoolDepts).toHaveLength(8)
  })

  it('hands whoever does not read the reports none', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 's', role: 'staff', permissions: ['dept_pool', 'dept_reports'] }))
    const data = await navDataFor()
    expect(data.deptPoolDepts).toBeUndefined()
  })

  it('opens Revenue on the sub-department last picked, else the home one (2026-10-10)', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'p', role: 'principal', permissions: ['revenue'] }))
    mocks.listSubDepartments.mockResolvedValue([
      { slug: 'fair', name: 'Fair', isHome: true },
      { slug: 'ir', name: 'IR', isHome: false },
    ])
    expect((await navDataFor()).revenueSub).toBe('fair')
    jar.values['vp-rev-sub'] = 'ir'
    expect((await navDataFor()).revenueSub).toBe('ir')
    jar.values['vp-rev-sub'] = 'gone'
    expect((await navDataFor()).revenueSub).toBe('fair')
  })

  it('folds HR’s sidebar and Finance’s (2026-10-14) from their cookie, never the Principal’s own', async () => {
    jar.values['vp-hr-nav'] = 'collapsed'
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'h', role: 'hr', permissions: ['team'] }))
    expect((await frameFor()).hrNavCollapsed).toBe(true)
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'f', role: 'finance', permissions: ['treasury'] }))
    expect((await frameFor()).hrNavCollapsed).toBe(true)
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'p', role: 'principal', permissions: ['treasury'] }))
    expect((await frameFor()).hrNavCollapsed).toBe(false)
    delete jar.values['vp-hr-nav']
  })

  it('hands every view Marketing’s Appearance: its pages open in any of them (2026-12-24)', async () => {
    jar.values['vp-mkt-look'] = JSON.stringify({ size: 'XL', font: 'Inter', density: 'comfortable' })
    for (const role of ['principal', 'finance', 'hr', 'marketing']) {
      mocks.requireAuth.mockResolvedValue(withActions({ id: role, role, permissions: ['treasury'] }))
      expect((await frameFor()).mktLook?.size, role).toBe('XL')
    }
    delete jar.values['vp-mkt-look']
  })

  it('tells the shell when it is a phone', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'p', role: 'principal', permissions: ['treasury'] }))
    jar.ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
    expect((await frameFor()).phone).toBe(false)
    jar.ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'
    expect((await frameFor()).phone).toBe(true)
    expect(nav.redirect).not.toHaveBeenCalled()
    jar.ua = ''
  })

  it('sends Finance’s view on a phone to the Finance app (2026-10-16) — on a computer it stays', async () => {
    mocks.requireAuth.mockResolvedValue(withActions({ id: 'f', role: 'finance', permissions: ['treasury'] }))
    jar.ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36'
    await frameFor()
    expect(nav.redirect).not.toHaveBeenCalled()
    jar.ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
    await frameFor()
    expect(nav.redirect).toHaveBeenCalledWith('/fin-app')
    jar.ua = ''
  })
})
