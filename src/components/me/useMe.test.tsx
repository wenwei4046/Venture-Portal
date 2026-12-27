import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const readToday = vi.hoisted(() => vi.fn())
vi.mock('@/lib/me/read', () => ({
  readToday, photoLink: vi.fn(), readDocuments: vi.fn(), readMe: vi.fn(), readOrg: vi.fn(), readPayslips: vi.fn(), readRecord: vi.fn(), readTeam: vi.fn(),
}))
import { useMe } from './useMe'

const FIVE = 5 * 60 * 1000
let seen: DocumentVisibilityState = 'visible'
const look = (v: DocumentVisibilityState) => act(async () => { seen = v; document.dispatchEvent(new Event('visibilitychange')) })
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers()
  seen = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => seen)
  readToday.mockReset().mockResolvedValue({ ok: false, reason: '' })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('today’s punch', () => {
  it('is read as the page comes up and every five minutes while it is looked at', async () => {
    renderHook(() => useMe())
    expect(readToday).toHaveBeenCalledTimes(1)
    await pass(FIVE * 2)
    expect(readToday).toHaveBeenCalledTimes(3)
  })

  it('is not read while nobody sees the page, and once as it is seen again', async () => {
    renderHook(() => useMe())
    await look('hidden')
    await pass(FIVE * 6)
    expect(readToday).toHaveBeenCalledTimes(1)
    await look('visible')
    expect(readToday).toHaveBeenCalledTimes(2)
  })

  it('is never read where Me is off', async () => {
    renderHook(() => useMe(false))
    await pass(FIVE)
    expect(readToday).not.toHaveBeenCalled()
  })
})
