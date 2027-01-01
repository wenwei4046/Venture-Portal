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

  const files = sources('src').map((file) => ({ file, text: read(file) }))
  const naming = (what: RegExp) => files.filter((f) => what.test(f.text)).map((f) => f.file).sort()
  const ASKS = 'src/lib/system-health/watch.ts'

  it('no code of the portal’s is the watch’s, and who knows where it is: the owner’s phone, and the one file that asks it', () => {
    expect(files.length).toBeGreaterThan(1000)
    expect(naming(/from '[^']*\/watch\/src\//)).toEqual([])
    const phone = [
      'src/app/(fin-app)/fin-app/profile/page.tsx', // WATCH_IS_SET alone: is there a switch to draw
      'src/components/fin-app/WatchRow.tsx',
      'src/components/pwa/PwaRegister.tsx',
      'src/components/pwa/watch-phone.ts',
    ]
    expect(naming(/\bWATCH_(URL|IS_SET)\b/).filter((file) => file !== 'src/lib/watch/config.ts')).toEqual([...phone, ASKS])
    for (const file of phone) expect(read(file), file).not.toMatch(/'use server'|server-only/)
  }, 30_000)

  // 2027-01-02, the owner's yes: System Health reads the watch. One file, one page, one GET — a door to read through, and no wider.
  it('the portal’s server asks it in one place, for one page, and can only read', () => {
    const text = read(ASKS)
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text.match(/\bfetch\(/g)).toHaveLength(1)
    // Its address, and the page it links to. Nothing else of the watch's, and no way to change anything there.
    expect([...text.matchAll(/\$\{WATCH_URL\}([^`]*)`/g)].map((m) => m[1]).sort()).toEqual(['/feed', '/status'])
    expect(text).not.toMatch(/\bmethod\b|'use server'|createClient|adminClient|supabase/)
    // The key is read here alone, and never by a name a browser's code would carry.
    expect(naming(/WATCH_FEED_CLIENT_(ID|SECRET)/)).toEqual([ASKS])
    expect(naming(/NEXT_PUBLIC_WATCH_(?!URL\b|PUSH_KEY\b)/)).toEqual([])
    expect(naming(/system-health\/watch'/)).toEqual(['src/app/(portal)/system-health/page.tsx'])
  }, 30_000)
})
