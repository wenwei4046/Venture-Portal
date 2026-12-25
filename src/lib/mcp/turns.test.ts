import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BUSY, turns } from './turns'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

const job = (ms: number) => () => new Promise<number>(resolve => setTimeout(() => resolve(ms), ms))

it('answers a few at a time, first come first served', async () => {
  const inTurn = turns(2, 10_000)
  const began: number[] = []
  let together = 0, most = 0
  const all = [1, 2, 3, 4, 5].map(n => inTurn(async () => {
    began.push(n)
    most = Math.max(most, ++together)
    await job(100)()
    together--
  }))
  await vi.advanceTimersByTimeAsync(1_000)
  await Promise.all(all)
  expect([most, began]).toEqual([2, [1, 2, 3, 4, 5]])
})

it('tells who has waited too long, and goes on with the rest; one that fails gives its place up too', async () => {
  const inTurn = turns(1, 500)
  const first = inTurn(job(2_000))
  const second = inTurn(job(1)).catch((e: Error) => e.message)
  await vi.advanceTimersByTimeAsync(600)
  expect(await second).toBe(BUSY)
  const third = inTurn(async () => { throw new Error('its own') }).catch((e: Error) => e.message)
  const fourth = inTurn(job(1)).catch((e: Error) => e.message)
  await vi.advanceTimersByTimeAsync(400)
  // Both wait on the first, which has not finished: 500 ms is their patience.
  await vi.advanceTimersByTimeAsync(2_000)
  expect(await first).toBe(2_000)
  expect(await third).toBe(BUSY)
  expect(await fourth).toBe(BUSY)
  const failing = inTurn(async () => { throw new Error('its own') }).catch((e: Error) => e.message)
  const after = inTurn(job(5))
  await vi.advanceTimersByTimeAsync(10)
  expect([await failing, await after]).toEqual(['its own', 5])
})
