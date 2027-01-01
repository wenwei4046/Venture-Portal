import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// The watch (watch/, 2027-01-01) is a Worker of its own in this repository: its own package, tests and types. The portal's
// build and tests must not pick it up — and the portal must run the same with the watch broken, or not there.

const ROOT = resolve(__dirname, '../../..')
const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')
const sources = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) && !/\.test\./.test(e.name) ? [`${dir}/${e.name}`] : [])

describe('the portal and the watch stand apart', () => {
  it('neither of the portal’s TypeScript projects reads watch/, nor do its tests', () => {
    for (const file of ['tsconfig.json', 'tsconfig.build.json']) {
      expect((JSON.parse(read(file)) as { exclude: string[] }).exclude, file).toContain('watch')
    }
    expect(read('vitest.config.ts')).toContain(`include: ['src/**/*.{test,spec}.{ts,tsx}']`)
  })

  it('no code of the portal’s is the watch’s, and only the phone ever speaks to it', () => {
    const files = sources('src').map((file) => ({ file, text: read(file) }))
    expect(files.length).toBeGreaterThan(1000)
    expect(files.filter((f) => /from '[^']*\/watch\/src\//.test(f.text)).map((f) => f.file)).toEqual([])
    const speaking = files.filter((f) => /\bWATCH_(URL|IS_SET)\b/.test(f.text) && f.file !== 'src/lib/watch/config.ts')
    expect(speaking.map((f) => f.file).sort()).toEqual([
      'src/app/(fin-app)/fin-app/profile/page.tsx', // WATCH_IS_SET alone: is there a switch to draw
      'src/components/fin-app/WatchRow.tsx',
      'src/components/pwa/PwaRegister.tsx',
      'src/components/pwa/watch-phone.ts',
    ])
    for (const f of speaking) expect(f.text, f.file).not.toMatch(/'use server'|server-only/)
  }, 30_000)
})
