import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// No descriptions on the page (2026-10-12, DESIGN.md › No descriptions on the
// page). The user, circling six of them on HR's pages: "find all this wording
// … like a description, i want delete it, cause this cause the view too
// messy". Page subtitles, section ledes, explanatory notices, usage hints and
// a menu row's second line went from every portal page. A scan cannot tell a
// description from data in general, but it can keep the three shapes they
// came in from coming back with the next page or prototype: a kit head's
// subtitle, a `.page-sub` line, and a hint that says where to click.

// Vitest runs from the repository root.
const ROOT = process.cwd()
const where = (path: string) => relative(ROOT, path).replace(/\\/g, '/')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.tsx?$/.test(entry.name) && !entry.name.includes('.test.') ? [path] : []
  })
}

// The portal's pages and the shared pieces they are built from. Not the phone
// apps (components/member, components/hr-app) nor Me (components/me), whose
// shapes are not the portal's — the HR app, Me, the Finance app and the
// Marketing app are held below, in their own (since 2026-11-28); the Revenue
// app is not — and not a PDF / CSV export (`export/`, `_format/`): a document
// is not the view.
const files = [
  ...sources(resolve(ROOT, 'src/app/(portal)')),
  ...sources(resolve(ROOT, 'src/components')).filter(path => !/[\\/]components[\\/](member|hr-app|me)[\\/]/.test(path)),
]
  .filter(path => !/[\\/](export|_format)[\\/]/.test(path))
  .map(path => ({ at: where(path), text: readFileSync(path, 'utf8') }))

const lineOf = (text: string, index: number) => text.slice(0, index).split('\n').length

/** Each `<PageHead …>` with its props as written (a `>` inside `{…}` is not its end). */
function pageHeads(text: string): { line: number; props: string }[] {
  return [...text.matchAll(/<PageHead\b/g)].map(match => {
    const start = match.index + match[0].length
    let depth = 0
    let end = start
    for (; end < text.length; end++) {
      const ch = text[end]
      if (ch === '{') depth++
      else if (ch === '}') depth--
      else if (ch === '>' && depth === 0) break
    }
    return { line: lineOf(text, match.index), props: text.slice(start, end) }
  })
}

/**
 * What the page SHOWS: the code without its comments and without its
 * tooltips and labels — a comment, a `title=` or an `aria-label` may still
 * say how a row opens (the ⋯ button's "Actions — or right-click the row").
 */
const shown = (text: string) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
    .replace(/\b(title|aria-label)=("[^"]*"|'[^']*'|\{`[^`]*`\}|\{'[^']*'\}|\{"[^"]*"\})/g, '')

// A subtitle that is live data, not a description: who is signed in, the
// voucher's own description. Anything new here is a decision, not a detail.
// HR's Overview (2026-10-15, the Attendance handoff): where things stand — requests waiting, who is not in, the close.
const DATA_SUBTITLES = ['src/app/(portal)/admin/password/page.tsx', 'src/app/(portal)/dashboard/_components/HrOverview.tsx']
const DATA_PAGE_SUBS = ['src/app/(portal)/reconciliation/journal-entries/[id]/page.tsx']

// The hints the pages carried until 2026-10-12, as they opened a sentence. The
// behaviour they described stays (a right-click, a double-click, Shift for the
// browser's own menu); only the words went. A tooltip may still say it, held
// in a constant as much as in `title=` — "More actions — or right-click the
// row" — so the forms are matched as written, capital first.
const HINTS = [
  /Shift \+ right-click opens/,
  /Right-click (a|the|each) (row|bill|person|request|line)\b/,
  /Right-click to (invite|acknowledge|remove)/,
  /Double-click (to open|a (row|bill) to open)/,
  /Click a (person|card|request|customer) (for|to)\b/,
  /双击一行打开/,
  /highlights only/,
]

describe('no descriptions on the page', () => {
  it('finds the kit heads and the hints (the scan itself works)', () => {
    expect(files.filter(f => pageHeads(f.text).length > 0).length).toBeGreaterThan(10)
    expect(HINTS.some(hint => hint.test('Shift + right-click opens the browser’s own menu.'))).toBe(true)
    expect(shown('<button title="Actions — or right-click the row">⋯</button>')).toBe('<button >⋯</button>')
    expect(pageHeads('<PageHead eyebrow="A" title="B" right={<X onClick={() => go()} />} subtitle="Why" />')[0].props)
      .toContain('subtitle=')
  })

  it('gives a kit head a subtitle only where it is live data', () => {
    const described = files.flatMap(f => pageHeads(f.text)
      .filter(head => /\bsubtitle=/.test(head.props))
      .map(head => ({ at: f.at, line: head.line })))
    expect(described.filter(d => !DATA_SUBTITLES.includes(d.at)).map(d => `${d.at}:${d.line}`)).toEqual([])
  })

  it('draws a .page-sub line only for live data', () => {
    const subs = files.flatMap(f => [...f.text.matchAll(/\bpage-sub\b/g)].map(() => f.at))
    expect([...new Set(subs)].sort()).toEqual(DATA_PAGE_SUBS)
  })

  it('tells nobody where to click', () => {
    const told = files.flatMap(f => {
      const text = shown(f.text)
      return HINTS.flatMap(hint => {
        const found = text.match(hint)
        return found ? [`${f.at}: ${found[0]}`] : []
      })
    })
    expect(told).toEqual([])
  })
})

// The phone apps (2026-11-28 — the user, shown the Marketing app's More tiles with and without the line under each
// name: "b, do the same things to finance and hr app as well", then "yes, do lead view app as well"). The Marketing
// app, the HR app, the Finance app, Me (the HR and Finance apps' own) and the Lead View app say a tile, a menu row and
// a screen by its name alone: a line under it is live — a count, a state, who approves, where it goes — never what it
// is or how it works. Inside a sheet or a form everything stays, as in a portal window (a claim's kind, a sheet's
// question, a field's hint); a figure keeps its note. Not the Revenue app (not asked).
const appSources = (dirs: string[]) => dirs.flatMap(dir => sources(resolve(ROOT, dir))).map(path => ({ at: where(path), text: readFileSync(path, 'utf8') }))
const PHONE_SCREENS = appSources(['src/components/mkt-app', 'src/components/hr-app', 'src/components/fin-app', 'src/components/me', 'src/components/lead-app'])
const PHONE_ALL = [...PHONE_SCREENS, ...appSources(['src/app/(fin-app)', 'src/lib/mkt-app', 'src/lib/hr-app', 'src/lib/fin-app', 'src/lib/me'])]

/** What a Me screen may say under its title as a fixed sentence: that the login has no record to show (a fix, not a description). */
const NO_RECORD = ['Your staff record is not linked to this login. Ask HR.', 'This login has no staff record. Ask HR to link it.']
/** A choice inside a form says what it is: the claim form's two kinds (the Claim page's New request window, in one column). */
const FORM_CHOICES = ['src/components/mkt-app/screens/ClaimScreen.tsx: I paid — pay me back', 'src/components/mkt-app/screens/ClaimScreen.tsx: Pay the supplier']
/** The lines taken away that day — none comes back with the next handoff. */
const TAKEN_AWAY = [
  'Brand files and footage', 'Claims and direct payments', 'Who is late, who is free', 'Hand over somebody', 'Marketing P and L, cash flow',
  'A title, a type and its stages', 'Every day, week or month', 'Minutes, PIC link, deliverables', 'Font size, density',
  'Pop on screen, once per phone', 'The current one, then a new one twice', 'HR approves the new one', 'Send a request and follow its status',
  'Every change, who and when', 'pools and heads', 'One PV a payee', 'The list as it stands', 'Each month’s list as it was saved',
  'Paid on the last working day', 'Leave has its own page', 'Photos stay with HR', 'tap one for its audit trail', 'swipe to see each balance',
  'Every change goes to HR', 'Promoters, helpers or drivers', 'Only you and HR see them', 'Published by HR for everyone',
  'Phone, outlet, visit, note', 'Answer later', 'Overtime, correction, manpower', 'Profile, hierarchy, documents',
]

/** Each `<Tag …>`'s props as written (a `>` inside `{…}` — a JSX prop, an arrow — is not its end), comments taken out. */
function tagProps(text: string, tag: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1')
  return [...code.matchAll(new RegExp(`<${tag}\\b`, 'g'))].map(match => {
    const start = match.index + match[0].length
    let depth = 0
    let end = start
    for (; end < code.length; end++) {
      const ch = code[end]
      if (ch === '{') depth++
      else if (ch === '}') depth--
      else if (ch === '>' && depth === 0) break
    }
    return code.slice(start, end)
  })
}
/** A prop given as a fixed string (`sub="…"`, `sub={'…'}`), never one worked out. */
const fixedProp = (props: string, name: string) => new RegExp(`\\b${name}=(?:"([^"]*)"|\\{'([^']*)'\\}|\\{"([^"]*)"\\})`).exec(props)?.slice(1).find(v => v !== undefined) ?? null
const fixedProps = (files: { at: string; text: string }[], tag: string, name: string) =>
  files.flatMap(f => tagProps(f.text, tag).flatMap(props => {
    const value = fixedProp(props, name)
    return value === null ? [] : [`${f.at}: ${value}`]
  }))
const literalsOf = (text: string, re: RegExp) => [...shown(text).matchAll(re)].map(m => m[1])

describe('no descriptions in the phone apps', () => {
  it('reads every phone app (the scan itself works)', () => {
    expect(PHONE_SCREENS.length).toBeGreaterThan(40)
    const sample = [{ at: 'x.tsx', text: '<ListItem leading={<Tile bg="a">▣</Tile>} title="Make them pop up" subtitle="Pop on screen" onClick={() => go()} />\n<ListItem title="Memos" subtitle={line} />' }]
    expect(fixedProps(sample, 'ListItem', 'subtitle')).toEqual(['x.tsx: Pop on screen'])
    expect(fixedProps([{ at: 'y.tsx', text: '<Title title="Payslip" sub="Paid on the last working day" />' }], 'Title', 'sub')).toEqual(['y.tsx: Paid on the last working day'])
    expect(literalsOf("{ key: 'x', label: 'Library', sub: 'Brand files and footage' }", /\bsub: '([^']+)'/g)).toEqual(['Brand files and footage'])
  })

  it('says a Me screen by its title alone — but that a login has no record', () => {
    const subs = fixedProps(PHONE_SCREENS, 'Title', 'sub')
    expect(subs.filter(s => !NO_RECORD.some(line => s.endsWith(`: ${line}`)))).toEqual([])
  })

  it('draws no fixed line under a list row, a tile or a menu row', () => {
    const rows = fixedProps(PHONE_SCREENS, 'ListItem', 'subtitle')
    const spans = PHONE_SCREENS.flatMap(f => literalsOf(f.text, /className=\{s\.(?:menuSub|bigSub|mgrSub|kindRowSub)\}[^>]*>([^<{]*[^\s<{][^<{]*)</g).map(sub => `${f.at}: ${sub}`))
    const fields = PHONE_SCREENS.flatMap(f => [...literalsOf(f.text, /\bsub: '([^']+)'/g), ...literalsOf(f.text, /\bsub: "([^"]+)"/g)].map(sub => `${f.at}: ${sub}`))
    expect(rows).toEqual([])
    expect(spans).toEqual([])
    expect(fields.filter(f => !FORM_CHOICES.includes(f))).toEqual([])
  })

  it('keeps the lines taken away on 2026-11-28 from coming back', () => {
    const back = PHONE_ALL.flatMap(f => {
      const text = shown(f.text)
      return TAKEN_AWAY.filter(line => text.includes(line)).map(line => `${f.at}: ${line}`)
    })
    expect(back).toEqual([])
  })
})
