import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

// 27 Dec 2026, the user's own test: 492 requests in twenty minutes from one open page. Next fetches the page behind every link in view
// ahead — two requests a link, and all of them again after each write and each time a page is read again. Nobody looked at them: what is
// pressed for stands there with the press, drawn by the shell (shell/Coming.tsx). So no link of Marketing's is fetched ahead, on a
// computer or in the app, and no page either, but for the one row of the menu the pointer rests on (shell/MenuLink.tsx).

const ROOTS = ['src/components/mkt', 'src/components/mkt-app', 'src/app/(portal)/marketing', 'src/app/(portal)/claims']
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const at = path.join(dir, e.name)
    return e.isDirectory() ? files(at) : /\.tsx?$/.test(e.name) && !e.name.includes('.test.') ? [at] : []
  })
const code = ROOTS.flatMap(files).map(f => ({ f: f.replace(/\\/g, '/'), text: readFileSync(f, 'utf8') }))

/** Each `<Name …` as it is opened, over the braces and quotes in it. */
function opened(text: string, name: string): string[] {
  const out: string[] = []
  for (const m of text.matchAll(new RegExp(`<${name}(?=[\\s/>])`, 'g'))) {
    let depth = 0
    let quote = false
    for (let i = m.index + m[0].length; i < text.length; i++) {
      const c = text[i]
      if (c === '"' && !depth) quote = !quote
      else if (!quote && c === '{') depth++
      else if (!quote && c === '}') depth--
      else if (!quote && !depth && c === '>') { out.push(text.slice(m.index, i + 1)); break }
    }
  }
  return out
}
/** What the file calls next/link. */
const linkIn = (text: string) => /import\s+(\w+)[^'"]*from\s+['"]next\/link['"]/.exec(text)?.[1]

describe('no page of Marketing’s is fetched ahead', () => {
  const RESTED = 'src/components/mkt/shell/MenuLink.tsx'
  const links = code.filter(x => x.f !== RESTED).flatMap(({ f, text }) => { const name = linkIn(text); return name ? opened(text, name).map(tag => ({ f, tag })) : [] })

  it('every link says so', () => {
    expect(links.length).toBeGreaterThan(60)
    expect(links.filter(l => !/\sprefetch=\{false\}/.test(l.tag)).map(l => `${l.f}: ${l.tag.replace(/\s+/g, ' ').slice(0, 90)} — write prefetch={false}`)).toEqual([])
  })

  it('nothing asks the router for one by itself', () => {
    expect(code.filter(({ text }) => /\.prefetch\(|\b(warmWhenIdle|warmRoute|warmOnIntent|usualPages)\b/.test(text.replace(/\/\/.*$/gm, ''))).map(x => x.f)).toEqual([])
  })

  it('it finds one that does not say so', () => {
    const [a, b, c] = opened('<Link href={`/a/${x > 1 ? "b" : c}`} className="a > b">x</Link><Link\n  prefetch={false}\n  href="/b"\n/><LinkIcon /><Link href="/c" onClick={() => { go() }}>', 'Link')
    expect([a, b, c].map(t => /\sprefetch=\{false\}/.test(t))).toEqual([false, true, false])
    expect(a).toContain('className="a > b"')
  })
})
