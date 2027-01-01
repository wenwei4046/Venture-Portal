import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const watch = vi.hoisted(() => ({ watchPhone: vi.fn(), turnWatchOn: vi.fn(), turnWatchOff: vi.fn() }))
vi.mock('@/components/pwa/watch-phone', () => watch)
vi.mock('@/lib/watch/config', () => ({ WATCH_URL: 'https://watch.example' }))
import WatchRow from './WatchRow'

// Profile › This phone › Outage alerts (2027-01-01).
beforeEach(() => void watch.watchPhone.mockResolvedValue({ state: 'off' }))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const row = () => screen.findByRole('button', { name: /Outage alerts/ })

describe('Outage alerts', () => {
  it('turned on, the phone waits: its code, and the way to the watch’s page, which carries it there', async () => {
    watch.turnWatchOn.mockResolvedValue({ state: 'waiting', code: '4821', join: 'sealed-1' })
    render(<WatchRow />)
    expect(await row()).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(await row())
    const link = await screen.findByRole('link', { name: /Accept this phone · 4821/ })
    expect(link).toHaveAttribute('href', 'https://watch.example/status?join=sealed-1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(await row()).toHaveTextContent('Waiting to be accepted')
  })

  it('back from that page, it looks again', async () => {
    watch.watchPhone.mockResolvedValueOnce({ state: 'waiting', code: '4821' }).mockResolvedValue({ state: 'on' })
    render(<WatchRow />)
    await screen.findByRole('link', { name: /Accept this phone/ })
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(await screen.findByRole('link', { name: /Open the watch/ })).toHaveAttribute('href', 'https://watch.example/status')
  })

  it('on, a press turns them off', async () => {
    watch.watchPhone.mockResolvedValue({ state: 'on' })
    watch.turnWatchOff.mockResolvedValue({ state: 'off' })
    render(<WatchRow />)
    fireEvent.click(await row())
    await waitFor(() => expect(screen.queryByRole('link')).toBeNull())
    expect(watch.turnWatchOff).toHaveBeenCalledTimes(1)
  })

  it('says what went wrong', async () => {
    watch.turnWatchOn.mockResolvedValue({ state: 'off', reason: 'The watch could not be reached. Please try again.' })
    render(<WatchRow />)
    fireEvent.click(await row())
    expect(await screen.findByRole('alert')).toHaveTextContent('The watch could not be reached.')
    expect(await row()).toBeEnabled()
  })

  it('cannot be pressed where the phone cannot show them, and is not there where it never will', async () => {
    watch.watchPhone.mockResolvedValue({ state: 'install' })
    const { unmount } = render(<WatchRow />)
    expect(await row()).toBeDisabled()
    unmount()
    watch.watchPhone.mockResolvedValue({ state: 'unsupported' })
    const { container } = render(<WatchRow />)
    await waitFor(() => expect(watch.watchPhone).toHaveBeenCalledTimes(2))
    expect(container).toBeEmptyDOMElement()
  })
})
