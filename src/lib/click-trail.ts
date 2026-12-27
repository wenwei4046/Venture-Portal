/**
 * Back where one was, on ANY page (2026-12-25, the user: 确保每一个下一个 click button 都可以 access 到这样子的功能).
 *
 * Most of what a page shows is in its address. The rest — a tab kept in memory, a row opened, a card folded — is not, and
 * a reload would undo the very click that let the new release in. So the clicks that only changed the view are kept as
 * they happen, and pressed again once after the reload (`components/pwa/AutoUpdate`).
 *
 * A click pressed again must never DO anything. Kept are only clicks that changed the page and sent nothing (a tab may
 * read), on a control whose words are no action's, outside a form's submit. Anything else that changed the page without
 * sending is a step of something half done (an inline "Delete?"), and a view that had to be read cannot be told from an
 * action: the trail is `broken`, and the page is left alone until a write lands, another tab, or another page. A control
 * that only opens a view, though it reads for it (a chat), says so with `data-opens-view`; one that is a step of something
 * half done, though its words name no action (a tick on what is about to be approved), with `data-half-done`: pressed again
 * by itself it would stand on whatever the page holds by then, which nobody has read (2026-12-27). Its words are then the
 * record's (*Bright Print*), and say nothing of what it does. While one is ticked nothing is loaded at all
 * (`lib/app-update.ts` › `ticksStand`).
 */

import { sentCount, writtenCount } from './writes-watch'

export interface Step {
  /** Tag, role and words of the control, without digits (a count beside a tab moves). */
  name: string
  /** The words of the row it stands in; '' outside one. */
  row: string
  /** Its place in the page, for a control with no words. */
  path: string
  /** Which set of tabs it belongs to; '' = not a tab. */
  tabs: string
}

const KEY = 'vp-update-trail'
const KEPT_MS = 60_000
/** Clicks kept; past this the page has been worked in too much to be put back. */
export const TRAIL_MAX = 12

const CONTROL = 'button, [role="button"], [role="tab"], [role="switch"], [role="menuitem"], [role="option"], summary, a:not([href]), [data-opens-view]'
const TAB = '[role="tab"], [data-tab-key], [aria-current], [aria-selected]'
const ROW = 'tr, li, [role="row"]'
const HALF_DONE = '[data-half-done]'
/** Words of controls never pressed again: they do something, or hand something over. */
const ACTS = /\b(save|submit|send|delete|remove|approve|reject|void|cancel|confirm|pay|post|publish|create|add|new|apply|accept|decline|acknowledge|close period|lock|unlock|reset|sign|upload|import|copy|start|stop|retry|generate|claim|book|assign|move|undo|discard|clock|punch|allow|block|disconnect|invite|record)\b/i
const HANDS_OVER = /\b(export|download|print|share|pdf|csv|excel|open file)\b/i

const words = (el: Element) => (el.getAttribute('aria-label') || el.textContent || '').replace(/[\d.,]+/g, '#').replace(/\s+/g, ' ').trim().slice(0, 80)

function pathOf(el: Element): string {
  const at: string[] = []
  for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) {
    at.push(`${e.tagName}:${e.parentElement ? [...e.parentElement.children].indexOf(e) : 0}`)
  }
  return at.reverse().join('>')
}

export function controlOf(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest(CONTROL) : null
}

export function handsOver(el: Element): boolean {
  return !el.matches(HALF_DONE) && HANDS_OVER.test(words(el))
}

/** A tab, or the neighbour of the one marked open: many sets mark only that one (`aria-current`). */
function isTab(el: Element): boolean {
  return el.matches(TAB) || [...(el.parentElement?.children ?? [])].some((other) => other.matches('button') && other.matches(TAB))
}

function stepOf(el: Element): Step {
  const row = el.closest(ROW)
  return {
    name: `${el.tagName}|${el.getAttribute('role') ?? ''}|${words(el)}`,
    row: row && row !== el ? words(row) : '',
    path: pathOf(el),
    tabs: isTab(el) && el.parentElement ? pathOf(el.parentElement) : '',
  }
}

export class ClickTrail {
  private steps: Step[] = []
  private stuck = false

  clear(): void {
    this.steps = []
    this.stuck = false
  }

  /** The page holds a step of something half done, or has been worked in too much to put back. */
  get broken(): boolean {
    return this.stuck || this.steps.length > TRAIL_MAX
  }

  /** What was half done is done: its write has landed. */
  mend(): void {
    this.stuck = false
  }

  /**
   * A click is about to land on `target`. Calls `done` once its effect can be told (`ms` later), saying whether it sent
   * anything.
   */
  watch(target: EventTarget | null, ms: number, later: (fn: () => void, ms: number) => void, done: (sent: boolean) => void): void {
    const el = controlOf(target)
    const step = el ? stepOf(el) : null
    const tab = !!el && (isTab(el) || el.matches('[data-opens-view]'))
    const acts = !el || el.matches(HALF_DONE) || (ACTS.test(words(el)) && !tab) || (el instanceof HTMLButtonElement && el.type === 'submit' && !!el.form)
    const sentBefore = sentCount()
    const writtenBefore = writtenCount()
    const href = window.location.href
    let changed = false
    const observer = new MutationObserver(() => {
      changed = true
      observer.disconnect()
    })
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true })
    later(() => {
      observer.disconnect()
      const sent = sentCount() !== sentBefore
      if (window.location.href !== href) this.clear() // the address holds the place
      else if (changed && step && !(el && handsOver(el) && !tab)) {
        if (tab || (!sent && !acts)) this.push(step)
        else if (writtenCount() === writtenBefore) this.stuck = true
      }
      done(sent)
    }, ms)
  }

  private push(step: Step): void {
    if (step.tabs) {
      // Another tab of the same set: what was opened under the last one is gone.
      const first = this.steps.findIndex((s) => s.tabs === step.tabs)
      if (first >= 0) this.steps.length = first
      this.stuck = false // what was half done is under the tab left behind
    }
    this.steps.push(step)
  }

  /** Kept for the reload about to happen. */
  keep(): void {
    try {
      if (this.steps.length === 0) sessionStorage.removeItem(KEY)
      else sessionStorage.setItem(KEY, JSON.stringify({ href: window.location.href, at: Date.now(), steps: this.steps }))
    } catch {
      // No storage: the page opens at its start.
    }
  }
}

/** The trail kept for this page — once. */
export function keptTrail(): Step[] {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return []
    sessionStorage.removeItem(KEY)
    const kept = JSON.parse(raw) as { href: string; at: number; steps: Step[] }
    return kept.href === window.location.href && Date.now() - kept.at < KEPT_MS && Array.isArray(kept.steps) ? kept.steps : []
  } catch {
    return []
  }
}

/** The control a step was taken on, if the page has it — never a guess between two. */
export function findStep(step: Step): HTMLElement | null {
  const same = [...document.querySelectorAll<HTMLElement>(CONTROL)].filter((el) => {
    const s = stepOf(el)
    return s.name === step.name && s.row === step.row && !el.closest('[hidden], [aria-hidden="true"], [inert]')
  })
  const atPlace = same.find((el) => pathOf(el) === step.path)
  if (atPlace) return atPlace
  const worded = !step.name.endsWith('|')
  return worded && same.length === 1 ? same[0] : null
}

const STEP_WAIT_MS = 6_000
const STEP_LOOK_MS = 100

/** Press the kept clicks again, each once its control is on the page. Stops at the first that is not, or at a touch. */
export function replay(steps: Step[], later: (fn: () => void, ms: number) => void): void {
  let stopped = false
  const stop = () => {
    stopped = true
    window.removeEventListener('pointerdown', stop, true)
    window.removeEventListener('keydown', stop, true)
  }
  window.addEventListener('pointerdown', stop, true)
  window.addEventListener('keydown', stop, true)
  const next = (i: number, waited: number) => {
    if (stopped) return
    if (i >= steps.length || waited > STEP_WAIT_MS) return stop()
    const el = findStep(steps[i])
    // Drawn by the server, a control is on the page before React listens to it.
    const listening = !!el && Object.keys(el).some((k) => k.startsWith('__react'))
    if (!el || !listening) return later(() => next(i, waited + STEP_LOOK_MS), STEP_LOOK_MS)
    el.click()
    later(() => next(i + 1, 0), STEP_LOOK_MS)
  }
  later(() => next(0, 0), STEP_LOOK_MS)
}
