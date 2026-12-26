import { afterEach, describe, expect, it, vi } from 'vitest'
import { AWAY_RELOAD_MS, TYPING_GRACE_MS, isTypingField, mayReloadOn, readLiveVersion, updateStep, wasBusy } from './app-update'

describe('updateStep', () => {
  const base = { built: 'dpl_old', live: 'dpl_new', awayMs: 0, busy: false, mayReload: true }

  it('does nothing while the server runs the same build, cannot say, or the build has no name', () => {
    expect(updateStep({ ...base, live: 'dpl_old' })).toBe('none')
    expect(updateStep({ ...base, live: null })).toBe('none')
    expect(updateStep({ ...base, built: '' })).toBe('none')
  })

  it('leaves a newer build to the next click while the app is in use', () => {
    expect(updateStep(base)).toBe('wait')
    expect(updateStep({ ...base, awayMs: AWAY_RELOAD_MS - 1 })).toBe('wait')
  })

  it('loads it on return after half an hour away — unless a form was being filled', () => {
    expect(updateStep({ ...base, awayMs: AWAY_RELOAD_MS })).toBe('reload')
    expect(updateStep({ ...base, awayMs: 8 * 60 * 60_000 })).toBe('reload')
    expect(updateStep({ ...base, awayMs: AWAY_RELOAD_MS, busy: true })).toBe('wait')
  })

  it('always leaves it to the next click where a reload could cost unsaved work (the portal)', () => {
    expect(updateStep({ ...base, awayMs: 8 * 60 * 60_000, mayReload: false })).toBe('wait')
  })
})

describe('mayReloadOn', () => {
  it('is the Revenue app, whose screens hold nothing unsaved', () => {
    expect(mayReloadOn('/member')).toBe(true)
    expect(mayReloadOn('/member/preview')).toBe(true)
  })

  // 2026-10-08: the Product List is a page of the Revenue app and holds price edits until Save.
  it('is never the Product List, though it is in the Revenue app', () => {
    expect(mayReloadOn('/member/products')).toBe(false)
    expect(mayReloadOn('/member/products/anything')).toBe(false)
    expect(mayReloadOn('/member/productsheet')).toBe(true)
  })

  it('is never a portal page: HR › Payroll keeps edits until Save all', () => {
    expect(mayReloadOn('/hr-costing/payroll/2026-10')).toBe(false)
    expect(mayReloadOn('/dashboard')).toBe(false)
    expect(mayReloadOn('/revenue/fair/2026-09')).toBe(false)
    expect(mayReloadOn('/login')).toBe(false)
    expect(mayReloadOn('/members')).toBe(false)
  })
})

describe('what counts as a form being filled', () => {
  const el = (html: string) => {
    const host = document.createElement('div')
    host.innerHTML = html
    return host.firstElementChild
  }

  it('is a field you type or pick in, not a button or a tick box', () => {
    expect(isTypingField(el('<input>'))).toBe(true)
    expect(isTypingField(el('<input type="number">'))).toBe(true)
    expect(isTypingField(el('<textarea></textarea>'))).toBe(true)
    expect(isTypingField(el('<select></select>'))).toBe(true)
    expect(isTypingField(el('<input type="checkbox">'))).toBe(false)
    expect(isTypingField(el('<button>Save</button>'))).toBe(false)
    expect(isTypingField(document.body)).toBe(false)
    expect(isTypingField(null)).toBe(false)
  })

  it('is still the focused field, or typing in the ten minutes before leaving', () => {
    const left = 100 * 60_000
    expect(wasBusy({ focused: el('<textarea></textarea>'), lastInputAt: null, hiddenAt: left })).toBe(true)
    expect(wasBusy({ focused: null, lastInputAt: left - 2 * 60_000, hiddenAt: left })).toBe(true)
    expect(wasBusy({ focused: null, lastInputAt: left - TYPING_GRACE_MS, hiddenAt: left })).toBe(false)
    expect(wasBusy({ focused: null, lastInputAt: null, hiddenAt: left })).toBe(false)
  })
})

describe('readLiveVersion', () => {
  afterEach(() => vi.unstubAllGlobals())

  it("reads the build's name off /sw.js without the browser's cache", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 200, headers: { 'x-app-version': 'dpl_new' } }))
    vi.stubGlobal('fetch', fetch)
    await expect(readLiveVersion()).resolves.toBe('dpl_new')
    expect(fetch).toHaveBeenCalledWith('/sw.js', { method: 'HEAD', cache: 'no-store' })
  })

  it('cannot say when the request fails, the answer is not OK, or the header is missing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
    await expect(readLiveVersion()).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 503 })))
    await expect(readLiveVersion()).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 200 })))
    await expect(readLiveVersion()).resolves.toBeNull()
  })
})
