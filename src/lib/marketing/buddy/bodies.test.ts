// @vitest-environment node
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { unpack } from './bodies'
import { KINDS } from './rules'

// InHub's buddy-bodies.test.js (2026-12-23): the twelve in public/buddies, light enough for a phone and whole when unpacked.

const file = (f: string) => path.join(process.cwd(), 'public/buddies', f)
const buffer = (b: Buffer) => new Uint8Array(b).buffer as ArrayBuffer

describe('the figurines', () => {
  it('all twelve are there with a picture for the settings, and light enough for a phone', () => {
    // Beside them the pictures of figure.ts: a sheet each, their faces, the snacks, the house (figure.test.ts); and their
    // Home's: the pictures one may hang, two floors, the sample of Upload 3D.
    const PICTURES = ['faces.webp', 'home-pieces.webp', 'sheets', 'snacks.webp', 'planks.svg', 'grass.svg', 'rocket.glb']
    expect(fs.readdirSync(file('.')).filter(f => !PICTURES.includes(f) && !f.startsWith('art-')).sort()).toEqual(KINDS.flatMap(k => [`${k}.bin`, `${k}.webp`]).sort())
    for (const k of KINDS) {
      expect(fs.statSync(file(`${k}.bin`)).size, k).toBeLessThan(720_000)
      expect(fs.statSync(file(`${k}.webp`)).size, k).toBeLessThan(20_000)
    }
  })
  it('unpacked, every body has the parts it needs, and no hole in the net', async () => {
    for (const k of KINDS) {
      const l = await unpack(buffer(fs.readFileSync(file(`${k}.bin`))))
      const names = l.map(q => q.name)
      for (const n of ['head', 'body', 'armL', 'armR', 'browL', 'browR', 'eyeL', 'eyeR', 'teeth']) expect(names, `${k} ${n}`).toContain(n)
      for (const q of l) {
        let top = 0
        for (const v of q.index) top = Math.max(top, v)
        expect([q.position.length, q.normal.length, q.index.length % 3, top], `${k} ${q.name}`).toEqual([q.n * 3, q.n * 3, 0, q.n - 1])
      }
    }
  })
  it('a file that is cut off or something else is refused, not drawn', async () => {
    await expect(unpack(buffer(fs.readFileSync(file('tiger.bin')).subarray(0, 9000)))).rejects.toThrow()
    await expect(unpack(buffer(Buffer.from('<!DOCTYPE html>')))).rejects.toThrow()
  })
})
