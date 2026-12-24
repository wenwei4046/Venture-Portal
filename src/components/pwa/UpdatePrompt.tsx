'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import {
  AFTER_WRITE_MS,
  CHECK_EVERY_MS,
  CHECK_GAP_MS,
  CLICK_CHECK_MS,
  EditedFields,
  PROMPT_AFTER_MS,
  dialogOpen,
  guardHolds,
  mayReloadOn,
  readLiveVersion,
  saveWaits,
  updateStep,
  wasBusy,
} from '@/lib/app-update'
import { setWaitingUpdate } from '@/lib/update-moment'
import { onWriteLanded, sendingNow, watchWrites } from '@/lib/writes-watch'

// Module-level, so the defaults below are the same function on every render
// and the effect keeps its listeners and its timer.
function reloadPage() {
  window.location.reload()
}

/** The build this tab was last loaded again for: if that did not bring it, it is not tried by itself again. */
const TRIED_KEY = 'vp-update-tried'
function triedFor(live: string): boolean {
  try {
    return sessionStorage.getItem(TRIED_KEY) === live
  } catch {
    return true // Nothing can be remembered, so nothing would stop a loop.
  }
}

/**
 * A release reaching an app that is already open (2026-10-06; by itself since
 * 2026-12-25), mounted once in the root layout for the portal and every app. It
 * asks the server which build is live (lib/app-update.ts) when the page loads,
 * on every return to the screen, when the network comes back, every five
 * minutes in view, and on a click when the last answer is over a minute old.
 *
 * A newer build is then loaded by what the person does next — nobody presses
 * anything for it:
 *   - another page: the click lands, and that page is loaded from the new build;
 *   - an action: once its write has landed and its answer has been seen;
 *   - another screen of the Revenue app or another tab of a page (the address
 *     changes, the page does not); another tab of a phone app, another place in
 *     the CRM (lib/update-moment.ts — neither is in the address).
 * No click is ever swallowed. It is not loaded while the page holds something:
 * a field edited and still on screen (after an action: any field edited since the
 * page was opened), an open window, a `beforeunload` guard, a write on its way. The next click asks again; the bar at the top is only for a
 * copy that has gone ten minutes like that.
 *
 * After thirty minutes away the Revenue app still loads it on return
 * (lib/app-update.ts › mayReloadOn).
 */
export default function UpdatePrompt({
  built = process.env.NEXT_PUBLIC_APP_VERSION ?? '',
  readLive = readLiveVersion,
  reload = reloadPage,
  now = Date.now,
}: {
  built?: string
  readLive?: () => Promise<string | null>
  reload?: () => void
  now?: () => number
}) {
  const [ready, setReady] = useState(false)
  const [later, setLater] = useState(false)
  const hiddenAt = useRef<number | null>(null)
  const lastInputAt = useRef<number | null>(null)
  const askedAt = useRef<number | null>(null)
  const live = useRef<string | null>(null)
  const waitingSince = useRef<number | null>(null)
  const edited = useRef(new EditedFields())
  const pathname = usePathname()
  const shownPath = useRef(pathname)
  // Loads the waiting build if the page holds nothing; false when it stays.
  const take = useRef<(wordsOnly?: boolean) => boolean>(() => false)
  // A page or screen just arrived at: loaded from the new build now, or in a moment — a page left behind takes its
  // guard with it only after the next one is painted, and a write (or the screen's own reads, Server Actions in the
  // Revenue app) may be on its way. Five seconds at most.
  const looking = useRef<number | undefined>(undefined)
  const arrived = useRef(() => {
    window.clearInterval(looking.current)
    if (take.current() || !live.current) return
    let looks = 0
    looking.current = window.setInterval(() => {
      looks += 1
      if (sendingNow() && looks < 25) return
      window.clearInterval(looking.current)
      take.current()
    }, 200)
  })

  // Another page is on screen: before it is painted, it is loaded from the new build.
  useLayoutEffect(() => {
    if (shownPath.current === pathname) return
    shownPath.current = pathname
    edited.current.afterPageChange()
    arrived.current()
  }, [pathname])

  useEffect(() => {
    if (!built) return
    let alive = true
    watchWrites()

    take.current = (wordsOnly = false) => {
      const build = live.current
      if (!build || triedFor(build) || !navigator.onLine) return false
      if (sendingNow() || (wordsOnly ? edited.current.words() : edited.current.any()) || dialogOpen() || guardHolds()) return false
      try {
        sessionStorage.setItem(TRIED_KEY, build)
      } catch {
        return false
      }
      reload()
      return true
    }

    const ask = async (awayMs: number, busy: boolean) => {
      const t = now()
      if (askedAt.current !== null && t - askedAt.current < CHECK_GAP_MS && awayMs === 0) return
      askedAt.current = t
      const answer = await readLive()
      if (!alive) return
      const step = updateStep({ built, live: answer, awayMs, busy, mayReload: mayReloadOn(window.location.pathname) })
      if (step === 'none') {
        // The server answered with this very build (a release taken back): nothing waits any more.
        if (answer === built) {
          live.current = null
          waitingSince.current = null
          setWaitingUpdate(null)
          setReady(false)
        }
        return
      }
      live.current = answer
      waitingSince.current ??= t
      setWaitingUpdate((wordsOnly) => take.current(wordsOnly))
      if (t - waitingSince.current >= PROMPT_AFTER_MS || (answer && triedFor(answer))) setReady(true)
      if (step === 'reload') {
        // Shown under a reload too: a page guarding unsaved changes may keep it.
        setReady(true)
        reload()
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = now()
        return
      }
      const left = hiddenAt.current
      hiddenAt.current = null
      if (left === null) return
      setLater(false)
      void ask(now() - left, wasBusy({ focused: document.activeElement, lastInputAt: lastInputAt.current, hiddenAt: left }))
    }
    // A page restored whole from the back-forward cache (an installed app on
    // iOS often is) may come back without a visibility change of its own.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) onVisibility()
    }
    const onInput = (event: Event) => {
      lastInputAt.current = now()
      edited.current.note(event.target)
    }
    let clickedAt = -Infinity
    let touches = 0
    const onTouch = () => {
      touches += 1
    }
    const timers = new Set<number>()
    const later = (fn: () => void, ms: number) => {
      const id = window.setTimeout(() => {
        timers.delete(id)
        fn()
      }, ms)
      timers.add(id)
    }
    const onClick = () => {
      clickedAt = now()
      if (askedAt.current === null || now() - askedAt.current >= CLICK_CHECK_MS) void ask(0, true)
      if (!live.current) return
      // The same page under another address: a screen of the Revenue app, or a tab kept in the address (?tab=). Behind a
      // tab a page may still hold what was edited, so there nothing may have been, nor a Save be waiting.
      const { href: from, pathname: page } = window.location
      const free = () => mayReloadOn(page) || !edited.current.everOnThisPage()
      if (!free() || (!mayReloadOn(page) && saveWaits())) return // asked before the click lands: the tab being left
      let moved = false
      const look = () => {
        if (moved || window.location.href === from || window.location.pathname !== page) return
        moved = true
        if (free()) arrived.current()
      }
      later(look, 60)
      later(look, 600) // a tab the server draws changes the address once it is drawn
    }
    // A write somebody asked for has landed: its answer stays on screen a moment, and nobody is interrupted.
    let settling = false
    const afterWrite = () => {
      if (!live.current || settling || now() - clickedAt > 30_000) return
      settling = true
      const settle = (left: number) => {
        const seen = touches
        later(() => {
          if (left > 0 && (touches !== seen || sendingNow())) return settle(left - 1)
          settling = false
          if (edited.current.everOnThisPage() || saveWaits()) return
          // A refusal is still to be read.
          if (![...document.querySelectorAll('[role="alert"]')].some((el) => el.textContent?.trim())) take.current()
        }, AFTER_WRITE_MS)
      }
      settle(5)
    }
    const offWrites = onWriteLanded(afterWrite)
    const onOnline = () => void ask(0, true)
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible') void ask(0, true)
    }, CHECK_EVERY_MS)

    void ask(0, true)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('input', onInput, true)
    document.addEventListener('change', onInput, true)
    window.addEventListener('online', onOnline)
    window.addEventListener('click', onClick, true)
    window.addEventListener('pointerdown', onTouch, true)
    window.addEventListener('keydown', onTouch, true)
    return () => {
      alive = false
      take.current = () => false
      setWaitingUpdate(null)
      offWrites()
      for (const id of timers) window.clearTimeout(id)
      window.clearInterval(looking.current)
      window.removeEventListener('click', onClick, true)
      window.removeEventListener('pointerdown', onTouch, true)
      window.removeEventListener('keydown', onTouch, true)
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('input', onInput, true)
      document.removeEventListener('change', onInput, true)
      window.removeEventListener('online', onOnline)
    }
  }, [built, readLive, reload, now])

  if (!ready || later) return null
  return (
    <div className="update-prompt print:hidden" role="status" aria-live="polite">
      <span className="update-prompt-text">A new version is ready.</span>
      <button type="button" className="update-prompt-go" onClick={() => reload()}>
        Update
      </button>
      <button type="button" className="update-prompt-later" onClick={() => setLater(true)} aria-label="Not now">
        ×
      </button>
    </div>
  )
}
