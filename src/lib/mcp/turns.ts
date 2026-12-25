import { ToolProblem } from './tool'

/**
 * One AI asks up to twenty things in the same moment, and the database is a small machine the whole company works on: a
 * burst of heavy reads took it down for 50 seconds (26 Dec 2026, 00:00). So a few are answered at a time and the rest
 * wait their turn — here within one instance of the server, and across them all by `ai_connector_asked()`'s own count.
 */
export const BUSY = 'The portal is still answering other questions. Ask this one again in a moment, and fewer at once.'

/** Runs at most `atOnce` together, first come first served; who has waited `patience` ms is told so. */
export function turns(atOnce: number, patience: number) {
  let running = 0
  const line: Array<() => void> = []
  return async function inTurn<T>(run: () => Promise<T>): Promise<T> {
    if (running < atOnce) running++
    else {
      await new Promise<void>((go, giveUp) => {
        const mine = () => {
          clearTimeout(timer)
          go()
        }
        const timer = setTimeout(() => {
          line.splice(line.indexOf(mine), 1)
          giveUp(new ToolProblem(BUSY))
        }, patience)
        line.push(mine)
      })
    }
    try {
      return await run()
    } finally {
      // The next in line takes this one's place; nobody waiting, it is free.
      const next = line.shift()
      if (next) next()
      else running--
    }
  }
}

export const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
