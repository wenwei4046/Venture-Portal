/**
 * A release reaching an app that is already open (2026-10-06).
 *
 * An installed app on a phone is resumed from memory, not reloaded, so it can
 * run an old build for days; and Next recalculates every Server Action's id per
 * build, so that old copy's reads start failing as soon as a release lands.
 * The build's name is baked into the bundle and answered by the server on
 * `/sw.js` (next.config.ts); `components/pwa/AutoUpdate` asks, and this is
 * what it decides with the answer.
 */

/** Away longer than this, a new version reloads the Revenue app on return — unless a form is being filled. */
export const AWAY_RELOAD_MS = 30 * 60_000
/** Typing this close to leaving counts as a form still being filled. */
export const TYPING_GRACE_MS = 10 * 60_000
/** While the app is in view, it asks again this often. */
export const CHECK_EVERY_MS = 5 * 60_000
/** A click asks too, when the last answer is older than this. */
export const CLICK_CHECK_MS = 60_000
/** A write's answer (a toast, the row that moved) stays this long before the page is loaded again. */
export const AFTER_WRITE_MS = 3_000
/** A build that loading the page again did not bring is tried again, on a click, only after this long. */
export const TRY_AGAIN_MS = 10 * 60_000
/** Two reasons to ask arriving together (a return fires more than one event) make one question. */
export const CHECK_GAP_MS = 10_000

export type UpdateStep = 'none' | 'wait' | 'reload'

/**
 * Where a long absence may end in a reload: the Revenue app (`/member`) only.
 * Its screens are read from the server and its quote is kept in the tab's
 * session storage, so a reload loses nothing. NOT the portal: a page like
 * HR › Payroll holds edits until *Save all* without guarding them, and they
 * may have been made long before anybody switched tabs — no check of typing or
 * focus can see those. There a new build waits for the next click — and so it does
 * on the Product List (`/member/products`, 2026-10-08), which holds its price
 * edits until Save in the same way.
 */
export function mayReloadOn(pathname: string): boolean {
  if (pathname === '/member/products' || pathname.startsWith('/member/products/')) return false
  return pathname === '/member' || pathname.startsWith('/member/')
}

/**
 * What to do once the server has answered: nothing (same build, no answer, or a
 * build that does not know its own name), wait for the next click, or — in the
 * Revenue app, after a long time away with nothing half-typed — simply load it.
 */
export function updateStep(input: { built: string; live: string | null; awayMs: number; busy: boolean; mayReload: boolean }): UpdateStep {
  if (!input.built || !input.live || input.live === input.built) return 'none'
  return input.mayReload && input.awayMs >= AWAY_RELOAD_MS && !input.busy ? 'reload' : 'wait'
}

const NOT_TYPED = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image', 'hidden'])

/** A field somebody types into: the one that had the focus when they left is their unfinished work. */
export function isTypingField(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag === 'INPUT') return !NOT_TYPED.has(((el as HTMLInputElement).type || 'text').toLowerCase())
  return (el as HTMLElement).isContentEditable === true
}

/**
 * Was a form being filled when the app went away? Its focus was still in a
 * field, or something was typed or picked in the last ten minutes before it
 * did. Unsaved work is the one thing a reload must never cost; waiting for the
 * next click costs nothing.
 */
export function wasBusy(input: { focused: Element | null; lastInputAt: number | null; hiddenAt: number }): boolean {
  if (isTypingField(input.focused)) return true
  return input.lastInputAt !== null && input.hiddenAt - input.lastInputAt < TYPING_GRACE_MS
}

/**
 * The live build's name, from the server — `null` when it cannot say (offline,
 * a deployment from before this existed). A plain HEAD request: it carries no
 * deployment pin, so with Vercel's Skew Protection on it still reaches the
 * newest deployment, not the one this page was loaded from.
 */
export async function readLiveVersion(): Promise<string | null> {
  try {
    const res = await fetch('/sw.js', { method: 'HEAD', cache: 'no-store' })
    return res.ok ? res.headers.get('x-app-version') : null
  } catch {
    return null
  }
}

function hasWords(el: Element): boolean {
  if (!isTypingField(el) || el instanceof HTMLSelectElement) return false
  const text = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : (el.textContent ?? '')
  return text.trim() !== ''
}

/**
 * What a page may still be holding (2026-12-25): the fields somebody typed or picked in and that are still on screen.
 * A search box holds nothing. A field whose form has closed is off the page, and so is what was in it.
 */
export class EditedFields {
  private fields = new Set<Element>()
  private sinceArrival = false

  note(target: EventTarget | null): void {
    if (!(target instanceof Element)) return
    if (target instanceof HTMLInputElement && (target.type === 'search' || /^\s*(search|find|filter)\b/i.test(target.placeholder || target.getAttribute('aria-label') || ''))) return
    if (target.closest('[role="search"]')) return
    this.fields.add(target)
    this.sinceArrival = true
  }

  private onScreen(): Element[] {
    for (const el of this.fields) if (!el.isConnected) this.fields.delete(el)
    return [...this.fields]
  }

  /** Work no field shows: a signature drawn, a card dragged. */
  noteDrawn(): void {
    this.sinceArrival = true
  }

  /** Anything edited on the page being looked at. */
  any(): boolean {
    return this.onScreen().length > 0
  }

  /**
   * Anything edited since this page was arrived at, its field on screen or not: HR › Payroll's window closes and what
   * was typed in it waits in the page for *Save all*.
   */
  everOnThisPage(): boolean {
    return this.sinceArrival
  }

  /** Words in a field still on screen — an emptied box (a chat's, its message sent) holds nothing. */
  words(): boolean {
    return this.onScreen().some(hasWords)
  }

  /** After a page change: a field still here belongs to the frame around the page (a chat box) — kept while it has words in it. */
  afterPageChange(): void {
    this.sinceArrival = false
    for (const el of this.onScreen()) if (!hasWords(el)) this.fields.delete(el)
  }
}

/** Would the page ask before it is left? Its own `beforeunload` guard answers, without leaving. */
export function guardHolds(): boolean {
  const probe = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(probe)
  return probe.defaultPrevented
}

/** A window open over the page: somebody is in the middle of something. */
export function dialogOpen(): boolean {
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open]')].some(
    (el) => !el.closest('[hidden], [aria-hidden="true"], [inert]'),
  )
}

/** Did this Server Action's answer say it changed something? Every write revalidates or sets a cookie; a read does neither. */
export function isWriteAnswer(headers: Headers): boolean {
  const kind = headers.get('x-action-revalidated')
  return !!kind && kind !== '0'
}

/** The Save and Discard buttons that can be pressed now, by their words. */
export function savesOpen(): string[] {
  return [...document.querySelectorAll('button')]
    .filter((b) => !b.disabled && /^\s*(save|discard)\b/i.test(b.textContent ?? '') && !b.closest('[hidden], [aria-hidden="true"], [inert]'))
    .map((b) => (b.textContent ?? '').trim())
}

/**
 * Does a Save or Discard wait to be pressed? Edits made by buttons alone (a switch, a chip) leave no field to see, only a
 * Save that opened up. One that could be pressed before anything was touched (Settings › Treasury's always can) says nothing.
 */
export function saveWaits(standing: readonly string[]): boolean {
  return savesOpen().some((words) => !standing.includes(words))
}

/**
 * Boxes ticked towards something not done yet (`data-half-done`: what is about to be approved, or paid). The ticks are the
 * page's alone, each on what was read; opening one of them and closing it again moves the address, and lets go of none.
 */
export function ticksStand(): boolean {
  return ['aria-checked', 'aria-pressed'].some((state) => document.querySelector(`[data-half-done][${state}="true"], [data-half-done][${state}="mixed"]`) !== null)
}

/** A menu open, a camera on, something playing: not the moment. */
export function inTheMiddle(): boolean {
  const shut = '[hidden], [aria-hidden="true"], [inert]'
  if ([...document.querySelectorAll('[role="menu"], [role="listbox"]')].some((el) => !el.closest(shut))) return true
  return [...document.querySelectorAll('video, audio')].some((m) => {
    const media = m as HTMLMediaElement
    return !!media.srcObject || (!media.paused && !media.ended && !media.muted)
  })
}

/** Inside the CRM, which says itself when it may be loaded again (components/member/crm/shared/update-place.ts). */
export function inCrm(): boolean {
  return mayReloadOn(window.location.pathname) && new URLSearchParams(window.location.search).get('view') === 'crm'
}
