import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

// 2026-12-27 — the price in Builder › Product drew two rings while it was typed: its box's own, and the one the view draws round whatever has the
// focus (`.mv :focus-visible`, frame.module.css). A box that draws the ring takes the other off what is typed in it.

const ROOT = join(process.cwd(), 'src/components/mkt')
const files = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.module.css'))
const rulesOf = (file: string) => [...readFileSync(join(ROOT, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, on, does]) => ({ on: on.trim(), does }))

it('one ring round what is typed: a box that draws it takes the view’s own off its field', () => {
  const boxes = files.flatMap(file => {
    const rules = rulesOf(file)
    return rules.filter(r => /:focus-within/.test(r.on) && /box-shadow:(?! none)/.test(r.does)).map(r => {
      const box = /\.[\w-]+/.exec(r.on)?.[0] ?? ''
      const its = new RegExp(`\\${box}(?![\\w-])[^,]*\\binput\\b`)
      // It has to win over the view's: by its state, by a class more, or by force. A file picked by its button has no field one sees.
      const off = rules.some(x => its.test(x.on) && (/opacity: 0;/.test(x.does) || (/outline: 0/.test(x.does) && (/!important/.test(x.does) || /:focus-visible/.test(x.on) || (x.on.match(/\./g) ?? []).length > 1))))
      return { box: `${file.replace(/\\/g, '/')} ${box}`, off }
    })
  })
  expect(boxes.filter(b => !b.off)).toEqual([])
  expect(boxes.map(b => b.box)).toEqual(expect.arrayContaining(['pack/pack.module.css .typed', 'billing/billing.module.css .price', 'frame/frame.module.css .search']))
})
