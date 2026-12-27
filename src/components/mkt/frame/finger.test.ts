import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// 27 Dec 2026 (PR 15) — under a finger every button, link and label of Marketing's new look has an unseen ::after 44 px wide, that
// gives it four sides and a place under its content (globals.css › Under a finger everything pressed …). One that draws with its own
// ::after has them too, unless it says otherwise: the tick of a Working Buddy that is chosen stood at the left of it on a phone, a late
// day's dot beside its mark, and a link that lies over its whole row was as small as its letters. None of it is seen with a mouse.

const root = join(process.cwd(), 'src/components')
const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).map(f => f.replaceAll('\\', '/')).filter(f => /^mkt(-app)?\/.*\.css$/.test(f)).sort()
interface Rule { of: string; at: string; says: string }
const rules = (f: string): Rule[] =>
  [...readFileSync(join(root, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .flatMap(m => m[1].split(/,(?![^(]*\))/).map(at => ({ of: f, at: at.trim().replace(/\s+/g, ' '), says: m[2] })))
const all = files.flatMap(rules)
const names = (r: Rule, side: string) => new RegExp(`(^|[\\s;])${side}:`).test(r.says)

/** Nothing one presses: a bubble's tail, a line between two people, a chart's day; and the pages still in their former dress. */
const NOT_PRESSED = [/say::after$/, /^\.fest > b::after$/, /li(:[\w-]+(\([^)]*\))?)*::after$/, /time::after$/]
const FORMER = /^mkt\/(products|myspace|project|content|ideas)\//

describe('what is drawn with an ::after, under a finger', () => {
  it('reads the stylesheets', () => expect(files.length).toBeGreaterThan(20))

  it('a mark that stands at a right or a lower edge names every side', () => {
    const loose = all.filter(r => r.at.endsWith('::after') && /position: absolute/.test(r.says) && !names(r, 'inset') && !(names(r, 'left') && names(r, 'top')))
    expect(loose.filter(r => !FORMER.test(r.of) && !NOT_PRESSED.some(x => x.test(r.at))).map(r => `${r.of} ${r.at}`)).toEqual([])
  })

  // The review of 27 Dec 2026: the password's window, Sign out and the memos stand outside the look (`data-mv`): their × was 32 px.
  it('the windows of the portal’s kits that open over the app are pressed as far as the rest', () => {
    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.slice(css.indexOf('@media (pointer: coarse) {\n'.replace('\n', '')))
    expect(rule).toMatch(/:where\(body:has\(\[data-mkt-app\]\) :is\(\[data-fin-dialog\], \.hrv-overlay\)\) :where\(button:not\(:disabled\), a\[href\]\)::after \{[^}]*inset: min\(0px, 50% - 22px\)/)
    // …by the names those windows have.
    expect(readFileSync(join(root, 'finv/Dialog.tsx'), 'utf8')).toContain('data-fin-dialog=""')
    expect(readFileSync(join(root, 'hrv/overlay.tsx'), 'utf8')).toMatch(/className="[^"]*\bhrv-overlay\b/)
  })

  it('a link that lies over its row is no box of its own', () => {
    const wide = all.filter(r => /> (a|button|:is\([^)]*\b(a|button)\b[^)]*\))::after$/.test(r.at) && names(r, 'inset'))
    const still = (r: Rule) => all.some(x => x.of === r.of && x.at === r.at.replace('::after', '') && /position: static/.test(x.says) && /isolation: auto/.test(x.says))
    expect(wide.length).toBeGreaterThan(2)
    expect(wide.filter(r => !still(r)).map(r => `${r.of} ${r.at}`)).toEqual([])
  })
})
