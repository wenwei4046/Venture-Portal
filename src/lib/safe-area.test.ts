import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SAFE_BOTTOM_BOOT, SAFE_BOTTOM_FLOOR_VAR, SAFE_BOTTOM_KEY, readSafeBottom, safeBottomFloor, type SafeBottomMemory } from './safe-area'

// After a reload the installed app on an Android phone (three-button
// navigation) was still drawn under the phone's own buttons while the inset
// that lifts the bottom bar came back as 0: Today · Insight · Quote · Arena ·
// Profile sat under them, a few pixels of its top edge showing (user's
// screenshot, 2026-10-10). The tab now remembers the inset it was given.

const phone: SafeBottomMemory = { width: 412, height: 915, inset: 48 }

describe('readSafeBottom', () => {
  it('reads what the tab remembered', () => {
    expect(readSafeBottom(JSON.stringify(phone))).toEqual(phone)
  })

  it('reads nothing from nothing, from garbage, or from an inset of 0', () => {
    expect(readSafeBottom(null)).toBeNull()
    expect(readSafeBottom('')).toBeNull()
    expect(readSafeBottom('{oops')).toBeNull()
    expect(readSafeBottom('null')).toBeNull()
    expect(readSafeBottom(JSON.stringify({ width: 412, height: 915 }))).toBeNull()
    expect(readSafeBottom(JSON.stringify({ ...phone, inset: 0 }))).toBeNull()
    expect(readSafeBottom(JSON.stringify({ ...phone, width: '412' }))).toBeNull()
  })
})

describe('safeBottomFloor', () => {
  const at = { width: 412, height: 915 }

  it('holds the bar up on the remembered inset when a reload hears 0 in the same window', () => {
    expect(safeBottomFloor({ ...at, inset: 0, heard: false, memory: phone })).toBe(48)
  })

  it('believes the browser the moment it gives this page an inset — a later 0 too', () => {
    expect(safeBottomFloor({ ...at, inset: 48, heard: true, memory: phone })).toBe(0)
    expect(safeBottomFloor({ ...at, inset: 24, heard: true, memory: phone })).toBe(0)
    // The keyboard is up, or the phone moved to gesture navigation: real.
    expect(safeBottomFloor({ ...at, inset: 0, heard: true, memory: phone })).toBe(0)
  })

  it('has nothing to hold with nothing remembered — a fresh launch, a desktop, a phone with no bar', () => {
    expect(safeBottomFloor({ ...at, inset: 0, heard: false, memory: null })).toBe(0)
  })

  it('leaves another window to the browser alone (turned sideways, resized, shrunk by a keyboard)', () => {
    expect(safeBottomFloor({ width: 915, height: 412, inset: 0, heard: false, memory: phone })).toBe(0)
    expect(safeBottomFloor({ width: 412, height: 867, inset: 0, heard: false, memory: phone })).toBe(0)
    expect(safeBottomFloor({ width: 390, height: 915, inset: 0, heard: false, memory: phone })).toBe(0)
  })
})

describe('the head script (SAFE_BOTTOM_BOOT) is safeBottomFloor before the browser says anything', () => {
  function boot(stored: string | null, width: number, height: number): number {
    const root = document.createElement('html')
    const storage = { getItem: (key: string) => (key === SAFE_BOTTOM_KEY ? stored : null) }
    // Its globals, handed in by name: the tab's storage, the window, the page.
    new Function('sessionStorage', 'innerWidth', 'innerHeight', 'document', SAFE_BOTTOM_BOOT)(storage, width, height, { documentElement: root })
    const floor = root.style.getPropertyValue(SAFE_BOTTOM_FLOOR_VAR)
    return floor ? parseFloat(floor) : 0
  }

  const cases: [string, string | null, number, number][] = [
    ['same window', JSON.stringify(phone), 412, 915],
    ['fractional inset', JSON.stringify({ ...phone, inset: 47.619 }), 412, 915],
    ['another height', JSON.stringify(phone), 412, 867],
    ['another width', JSON.stringify(phone), 915, 412],
    ['nothing stored', null, 412, 915],
    ['garbage', '{oops', 412, 915],
    ['inset 0', JSON.stringify({ ...phone, inset: 0 }), 412, 915],
    ['strings', JSON.stringify({ width: '412', height: '915', inset: 48 }), 412, 915],
  ]

  it.each(cases)('%s', (_label, stored, width, height) => {
    expect(boot(stored, width, height)).toBe(safeBottomFloor({ inset: 0, heard: false, width, height, memory: readSafeBottom(stored) }))
  })

  it('never throws, whatever the storage does', () => {
    const throwing = { getItem: () => { throw new Error('blocked') } }
    expect(() => new Function('sessionStorage', 'innerWidth', 'innerHeight', 'document', SAFE_BOTTOM_BOOT)(throwing, 412, 915, { documentElement: document.createElement('html') })).not.toThrow()
  })
})

// Every bar the live app stands at the bottom of the screen reads --safe-bottom,
// never the bare env(): the bare inset is the one a reload loses.
const ROOT = process.cwd()
const where = (path: string) => relative(ROOT, path).replace(/\\/g, '/')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.(tsx?|css)$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : []
  })
}

/** The code without its comments — a comment may name the inset; only a style may use it. */
const uncommented = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')

/** May still use the bare inset, and why. */
const BARE_ALLOWED: Record<string, string> = {
  'src/app/globals.css': '--safe-bottom itself, and the probe that reads the browser',
  'src/components/member/app/shell.module.css': "var(--safe-bottom)'s own fallback",
  'src/components/member/member.module.css': 'MemberWorkspace — /member/preview only',
  'src/components/member/MemberLiveWorkspace.module.css': 'MemberWorkspace — /member/preview only',
}
const PREVIEWS = 'src/components/member/design-preview/'

describe('bottom bars stand on --safe-bottom', () => {
  const using = sources(resolve(ROOT, 'src'))
    .map(where)
    .filter(path => uncommented(readFileSync(resolve(ROOT, path), 'utf8')).includes('env(safe-area-inset-bottom'))
  const bare = using.filter(path => !path.startsWith(PREVIEWS) && !(path in BARE_ALLOWED))

  it('finds the bare inset where it is allowed (the scan itself works)', () => {
    expect(using).toEqual(expect.arrayContaining(['src/app/globals.css', 'src/components/member/member.module.css']))
  })

  it('finds no bare env(safe-area-inset-bottom) outside the allowed files', () => {
    expect(bare).toEqual([])
  })

  it('the Revenue app bar and the portal tab bar read it', () => {
    expect(readFileSync(resolve(ROOT, 'src/components/member/app/shell.module.css'), 'utf8')).toMatch(/\.navLive \{ padding-bottom: var\(--safe-bottom/)
    expect(readFileSync(resolve(ROOT, 'src/components/layout/BottomTabBar.tsx'), 'utf8')).toContain('pb-[var(--safe-bottom)]')
  })

  // 27 Dec 2026, the review of the Marketing app: the kit's drawers end above the portal's tab bar, and left the app's own — which floats —
  // free under them: a tab pressed there changed the page behind an open drawer.
  it('in the Marketing app what the HR kit opens covers the tabs, and stands on it at its foot', () => {
    const kit = uncommented(readFileSync(resolve(ROOT, 'src/components/hrv/hrv.module.css'), 'utf8')).replace(/\s+/g, ' ')
    const inApp = (cls: string) => new RegExp(`:global\\(body:has\\(\\[data-mkt-app\\]\\)\\) \\.${cls} \\{([^}]*)\\}`).exec(kit)?.[1] ?? ''
    expect(inApp('scrim')).toContain('inset: 0')
    expect(inApp('drawer')).toMatch(/inset: 0;.*padding-bottom: var\(--safe-bottom\)/)
    expect(uncommented(readFileSync(resolve(ROOT, 'src/app/globals.css'), 'utf8'))).toMatch(/body:has\(\[data-mkt-app\]\) \{[^}]*--tabbar-h: 0px/)
  })

  // Everything the Revenue app slides over the whole screen reaches its bottom
  // edge: on a phone with three buttons the last ~48px sat behind them, a
  // reload or not (Start a quote's last brand, Add to quote's foot). Each keeps
  // its white running on under the bar and its contents above it.
  it.each([
    ['src/components/member/app/sheet.module.css', 'panel'],
    ['src/components/member/app/quote/quote.module.css', 'psPanel'],
    ['src/components/member/app/quote/quote.module.css', 'pickPanel'],
    ['src/components/member/app/notifications/notifications.module.css', 'page'],
    ['src/components/member/app/profile/profile.module.css', 'va'],
  ])('%s .%s stands above the phone’s bar', (file, cls) => {
    const css = uncommented(readFileSync(resolve(ROOT, file), 'utf8'))
    const rule = css.match(new RegExp(`(?:^|\\n)\\.${cls}\\s*\\{([^}]*)\\}`))
    expect(rule?.[1]).toMatch(/border-bottom:\s*var\(--sheet-safe, 0px\) solid transparent/)
  })

  // Only what the sheets' own ~30px does not already cover, so an iPhone keeps
  // its look — its home indicator is translucent (2026-10-10, a review note the
  // user passed on: the whole inset made every iPhone sheet's foot ~64px);
  // Android's three opaque buttons are cleared with air to spare.
  it('adds to a sheet only what its own padding does not cover', () => {
    const css = uncommented(readFileSync(resolve(ROOT, 'src/components/member/app/shell.module.css'), 'utf8'))
    expect(css).toMatch(/\n\.screen \{[^}]*--sheet-safe: max\(0px, calc\(var\(--safe-bottom, 0px\) - 30px\)\);/)
    expect(css).toMatch(/\n\.screen\[data-platform="android"\] \{ --sheet-safe: max\(0px, calc\(var\(--safe-bottom, 0px\) - 6px\)\); \}/)
  })
})

// 2026-10-12, the user's two screenshots of the HR app on an Android phone (three buttons): opened, the tab bar
// showed only its top edge above the phone's buttons; scrolled down by a navigation bar's height, the head went
// and the bar came. The frame was `height: 100dvh`, which the installed app made a navigation bar taller than the
// screen (Chrome's bottom chin), and the page under it was `min-height: 100dvh`. A phone app's frame is now FIXED
// to the screen — the document has nothing to scroll — and nothing on these surfaces is sized by a viewport unit.
describe('the phone apps fill the screen they are shown on, not 100dvh', () => {
  const rule = (file: string, selector: string) => {
    const css = uncommented(readFileSync(resolve(ROOT, file), 'utf8'))
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    return css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1] ?? ''
  }

  it.each([
    ['src/components/hr-app/hr-app.module.css', '.app'],
    ['src/components/member/app/shell.module.css', '.screenLive'],
    ['src/components/member/app/shell.module.css', '.appLive'],
    // The Marketing app (2026-11-28): Marketing's shell on a phone (2026-12-27).
    ['src/components/mkt/shell/shell.module.css', '.root[data-mkt-app]'],
  ])('%s %s is fixed to the screen', (file, selector) => {
    const body = rule(file, selector)
    expect(body).toMatch(/position:\s*fixed;/)
    expect(body).toMatch(/inset:\s*0;/)
    expect(body).not.toMatch(/\b100[dsl]?vh\b/)
  })

  it.each([
    'src/components/hr-app/hr-app.module.css',
    'src/app/(hr-app)/hr-app/layout.tsx',
    'src/components/mkt-app/app.module.css',
  ])('%s sizes nothing by the viewport’s height', file => {
    expect(uncommented(readFileSync(resolve(ROOT, file), 'utf8'))).not.toMatch(/\d+[dsl]?vh\b/)
  })

  // 2026-10-31, LOUIS's iPhone: Safari before 18.2 (his: iOS 17.6.1) places every fixed box inside a query container in that container
  // (WebKit bug 284945); `.app` held nothing in flow, so the whole Revenue app was a strip at the top of a white page.
  it('the Revenue app’s query container is the screen wherever the live app or its loading frame draws', () => {
    const app = uncommented(readFileSync(resolve(ROOT, 'src/components/member/app/RevenueApp.tsx'), 'utf8'))
    const frame = uncommented(readFileSync(resolve(ROOT, 'src/components/member/app/shell/AppFrame.tsx'), 'utf8'))
    expect(app).toMatch(/\$\{s\.app\} \$\{live \? s\.appLive : ""\}/)
    expect(frame).toMatch(/\$\{s\.app\} \$\{s\.appLive\}/)
  })

  it.each(['src/app/(hr-app)/hr-app/layout.tsx'])('%s: the ground is fixed too, so no page under the frame can scroll', file => {
    const layout = uncommented(readFileSync(resolve(ROOT, file), 'utf8'))
    expect(layout).toMatch(/position:\s*'fixed',\s*inset:\s*0/)
  })
})
