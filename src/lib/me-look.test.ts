import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss from 'postcss'
import { describe, expect, it } from 'vitest'

// ME IN LEAD VIEW'S COLOURS (2026-11-28 — the Lead View phone handoff, README › 8: "Structure and words are the
// existing Me screens; colours are Lead View's"). Lead View's phone draws Me with `data-me-look="lead"` inside its own
// `[data-lead-view]` frame; globals.css points Me's tokens at Lead View's palette there. A colour token added to the
// design system, or to Me, and left out here would show the HR theme's colour in the middle of Lead View — so the
// mapping names every one, and every --lv-* it reads exists.

const css = postcss.parse(readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8'))

function rule(selector: string, marker: string): Map<string, string> {
  let found: Map<string, string> | null = null
  css.walkRules(r => {
    if (found || r.selector !== selector) return
    const decls = new Map<string, string>()
    for (const n of r.nodes ?? []) if (n.type === 'decl') decls.set(n.prop, n.value)
    if (decls.has(marker)) found = decls
  })
  if (!found) throw new Error(`no ${selector} rule declares ${marker}`)
  return found
}

const lead = rule("[data-lead-view] [data-me-look='lead']", '--ds-accent')
const root = rule(':root', '--ds-page')
const me = rule('[data-me]', '--me-tile-1')

/** Every --lv-* the [data-lead-view] rules declare (the palette is split over a few of them). */
const palette = new Set<string>()
css.walkRules(r => {
  if (r.selector !== '[data-lead-view]') return
  for (const n of r.nodes ?? []) if (n.type === 'decl' && n.prop.startsWith('--lv-')) palette.add(n.prop)
})

describe("Me in Lead View's look", () => {
  it('names every colour and face the design system’s :root names', () => {
    const colours = [...root].filter(([name, value]) => /^--ds-/.test(name) && (/\brgb\(|#[0-9a-f]{3,8}\b/i.test(value) || /^--ds-(font-|chip-font)/.test(name))).map(([name]) => name)
    expect(colours.length).toBeGreaterThan(45)
    expect(colours.filter(name => !lead.has(name))).toEqual([])
  })

  it("names every one of Me's own colours but the camera's and the letter's (those are the same in every app)", () => {
    const own = [...me.keys()].filter(name => !/^--me-(cam|letter|ease)/.test(name))
    expect(own.length).toBeGreaterThan(30)
    expect(own.filter(name => !lead.has(name))).toEqual([])
  })

  it('reads only Lead View colours that exist', () => {
    const missing: string[] = []
    for (const [name, value] of lead) {
      for (const [, v] of value.matchAll(/var\((--lv-[\w-]+)\)/g)) if (!palette.has(v)) missing.push(`${name} → ${v}`)
    }
    expect(missing).toEqual([])
  })

  it('draws words and figures in Figtree, titles in Georgia — Lead View’s faces', () => {
    expect(lead.get('--ds-font-body')).toBe('var(--lv-font)')
    expect(lead.get('--ds-font-display')).toBe('var(--lv-font-title)')
    expect(lead.get('--ds-title-weight')).toBe('400')
  })
})
