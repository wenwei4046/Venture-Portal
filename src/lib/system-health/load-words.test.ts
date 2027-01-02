import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadFixes, loadHistory, loadRow } from './load-words'
import { readSaid, type Said } from './reading'
import { toFix } from './to-fix'

const SAMPLE = readFileSync(resolve(process.cwd(), 'watch/test/system-health.sample.json'), 'utf8')
const at = (JSON.parse(SAMPLE) as { now: number }).now
const said = readSaid(SAMPLE, at) as Said
const [going, over] = said.load!.strains

describe('how hard the database works', () => {
  it('too much for too long is a warning, with the watch’s own prompt; what is over is History’s', () => {
    expect(loadFixes(said, at)).toEqual([{
      key: `load-${going.id}`, title: 'Database is too busy', chip: 'Since 11:07', tone: 'alert', since: going.from, why: ['70 of 90 connections were taken.'],
      affects: 'Everybody. Pages open slowly, and may soon not open at all.', press: [{ words: 'Copy the prompt and paste it into the terminal', href: null }],
      evidence: [{ what: 'At its worst', words: '70 of 90 connections · 1 of 30 questions at once · longest read 0.0 seconds' }], prompt: going.prompt,
    }])
    expect(loadHistory(said)).toEqual([{ id: over.id, from: over.from, to: over.to, what: 'Database', why: 'It was answering 27 of the 30 questions the portal can ask at once. Its longest read took 4.2 seconds.' }])
  })

  it('stands after what is down and what is cut off, before the watch itself and the rest', () => {
    const keys = toFix({ at, state: 'said', said: { ...said, watch: { ...said.watch, phones: 0 } } }, at, '').map(f => f.key)
    expect(keys.indexOf(`load-${going.id}`)).toBe(keys.indexOf('phones') - 1)
    expect(keys.slice(0, keys.indexOf(`load-${going.id}`))).toEqual([expect.stringMatching(/^problem-/), expect.stringMatching(/^trouble-/), expect.stringMatching(/^fault-/)])
  })

  it('its row: at ease or too busy, how many are in use, and when that was — and nothing of now where nothing is known of it', () => {
    const calm = { ...said, load: { ...said.load!, strains: [over] } }
    expect(loadRow(said, true)).toEqual({ state: 'busy', words: '70 of 90 in use', at: said.load!.now!.at })
    // Too much at the last look, and not for five minutes yet: that is not at ease.
    expect(loadRow(calm, true).state).toBe('high')
    expect(loadRow({ ...calm, load: { ...calm.load, now: { ...calm.load.now!, high: false } } }, true).state).toBe('easy')
    expect(loadRow(calm, false)).toEqual({ state: 'unknown', words: null, at: said.load!.now!.at })
    for (const load of [null, { now: null, strains: [] }]) expect(loadRow({ ...said, load }, true)).toEqual({ state: 'unknown', words: null, at: null })
    expect(loadRow(null, false)).toEqual({ state: 'unknown', words: null, at: null })
  })

  it('a watch that does not say it yet has nothing of it', () => {
    expect([loadFixes({ ...said, load: null }, at), loadHistory({ ...said, load: null })]).toEqual([[], []])
  })

  it('a watch that has stopped looking does not say that it goes on', () => {
    expect(loadFixes({ ...said, watch: { ...said.watch, quiet: true } }, at)).toEqual([])
  })
})
