import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { meSample } from '@/components/lead-app/me-sample'
import type { MeData } from '@/lib/me/types'
import { Camera } from './Camera'

// THE CAMERA REDRAWN FOR EVERY APP (2026-11-28, .claude/rules/hr/attendance.md): the handoff's look, Me's behaviour —
// the shutter waits for the camera where the policy wants a photo, for a reason outside a flagging fence, and never
// opens outside a refusing one.

const HQ_NEAR = { latitude: 3.05034, longitude: 101.62, accuracy: 8 }
const FAR = { latitude: 3.07, longitude: 101.62, accuracy: 8 }
let at = HQ_NEAR
let camera: 'on' | 'off' = 'on'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-27T00:58:00Z'))
  at = HQ_NEAR
  camera = 'on'
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => (camera === 'on' ? { getTracks: () => [{ stop: vi.fn() }] } : Promise.reject(new Error('denied')))) },
  })
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: { getCurrentPosition: (ok: (p: { coords: typeof at }) => void) => ok({ coords: at }) },
  })
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined)
  // happy-dom's video takes no stream of ours: the feed is taken as given.
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { configurable: true, get: () => null, set: () => undefined })
})
afterEach(() => { vi.useRealTimers() })

async function open(over: Partial<MeData> = {}, dir: 'in' | 'out' = 'in', clock = '08:58:00') {
  const { data, today } = meSample()
  const onShoot = vi.fn(async () => true)
  const [h, m, s] = clock.split(':').map(Number)
  render(<Camera dir={dir} data={{ ...data, ...over }} today={today} nowSec={h * 3600 + m * 60 + s} phone computer={false} onClose={vi.fn()} onShoot={onShoot} />)
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  return { onShoot, shutter: screen.getByRole('button', { name: 'Take photo and punch' }) }
}

describe("Me's camera", () => {
  it('draws the handoff’s camera: the day, the hint, the server time and its pill, the place, the shutter’s line', async () => {
    const { shutter } = await open()
    expect(screen.getByText('Clock in')).toBeInTheDocument()
    expect(screen.getByText('Fri 27 Nov')).toBeInTheDocument()
    expect(screen.getByText('Face in the oval · hold still')).toBeInTheDocument()
    expect(screen.getByText('Live only · no gallery')).toBeInTheDocument()
    expect(screen.getByText('08:58:00')).toBeInTheDocument()
    expect(screen.getByText('On time')).toBeInTheDocument()
    expect(screen.getByText('Starts 09:00')).toBeInTheDocument()
    expect(screen.getByText('HQ · Jalan Puchong')).toBeInTheDocument()
    expect(screen.getByText(/^\d+ m away · inside the 150 m fence$/)).toBeInTheDocument()
    expect(screen.getByText('Inside')).toBeInTheDocument()
    expect(screen.getByText('Take a selfie to clock in')).toBeInTheDocument()
    expect(shutter).not.toBeDisabled()
  })

  it('clocking out before the end says Early out and how long before — the old warning line is gone', async () => {
    await open({}, 'out', '16:55:00')
    expect(screen.getByText('Clock out')).toBeInTheDocument()
    expect(screen.getByText('Early out')).toBeInTheDocument()
    expect(screen.getByText('1 h 05 m before 18:00')).toBeInTheDocument()
    expect(screen.queryByText(/this records an early out/)).toBeNull()
  })

  it('no camera where the policy wants a photo: the hint asks for it and the shutter waits', async () => {
    camera = 'off'
    const { shutter } = await open()
    expect(screen.getByText('Allow camera access to take the selfie')).toBeInTheDocument()
    expect(shutter).toBeDisabled()
  })

  it('outside a flagging fence the shutter waits for a reason; a refusing fence never opens it', async () => {
    at = FAR
    const { shutter, onShoot } = await open()
    expect(screen.getByText('Outside every fence')).toBeInTheDocument()
    expect(screen.getByText('Outside')).toBeInTheDocument()
    expect(shutter).toBeDisabled()
    fireEvent.change(screen.getByPlaceholderText('Why are you outside? e.g. Client visit, Mid Valley'), { target: { value: 'Client visit' } })
    expect(shutter).not.toBeDisabled()
    expect(onShoot).not.toHaveBeenCalled()
  })

  it('a refusing fence: the reason is not asked and the shutter stays shut', async () => {
    at = FAR
    const { data } = meSample()
    const { shutter } = await open({ policies: data.policies.map(p => ({ ...p, fenceMode: 'refuse' as const })) })
    expect(screen.getByText('Nearest HQ, 2.2 km. Punches are taken only inside a fence.')).toBeInTheDocument()
    expect(screen.queryByPlaceholderText(/Why are you outside/)).toBeNull()
    expect(shutter).toBeDisabled()
  })
})
