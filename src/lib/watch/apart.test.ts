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
  const DOOR = 'src/lib/system-health/door.ts'
  const SAYS = 'src/lib/system-health/check-in.ts'

  it('no code of the portal’s is the watch’s, and who knows where it is: the owner’s phone, the page that asks it, and the door', () => {
    expect(files.length).toBeGreaterThan(1000)
    expect(naming(/from '[^']*\/watch\/src\//)).toEqual([])
    const phone = [
      'src/app/(fin-app)/fin-app/profile/page.tsx', // WATCH_IS_SET alone: is there a switch to draw
      'src/components/fin-app/WatchRow.tsx',
      'src/components/pwa/PwaRegister.tsx',
      'src/components/pwa/watch-phone.ts',
    ]
    expect(naming(/\bWATCH_(URL|IS_SET)\b/).filter((file) => file !== 'src/lib/watch/config.ts')).toEqual([...phone, DOOR, ASKS])
    for (const file of phone) expect(read(file), file).not.toMatch(/'use server'|server-only/)
  }, 30_000)

  // 2027-01-02, the owner's yes: System Health reads the watch. One file, one page, one GET — a door to read through, and no wider.
  it('the portal’s server asks it in one place, for one page, and can only read', () => {
    const text = read(ASKS)
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text.match(/\bfetch\(/g)).toHaveLength(1)
    expect(text).toContain('fetch(open.feed, {')
    // The page it links to. Nothing else of the watch's, and no way to change anything there.
    expect([...text.matchAll(/\$\{WATCH_URL\}([^`]*)`/g)].map((m) => m[1])).toEqual(['/status'])
    expect(text).not.toMatch(/\bmethod\b|'use server'|createClient|adminClient|supabase/)
    expect(naming(/system-health\/watch'/)).toEqual(['src/app/(portal)/system-health/page.tsx'])
  }, 30_000)

  // 2027-01-02, the owner's yes to the second: the six crons say that they ran. One POST, to the watch's two doors, and none of them waits on it for more.
  it('and says something to it in one place, for the crons alone', () => {
    const text = read(SAYS)
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text.match(/\bfetch\(/g)).toHaveLength(1)
    expect(text).toContain('fetch(`${open.feed}/${what}`, {')
    expect(text).toContain(`send(what: 'jobs' | 'faults', said: object)`)
    expect(text).not.toMatch(/'use server'|createClient|adminClient|supabase\/|next\/server|next\/cache/)
    const { crons } = JSON.parse(read('vercel.json')) as { crons: { path: string }[] }
    expect(naming(/system-health\/check-in'/)).toEqual(crons.map((c) => `src/app${c.path}/route.ts`).sort())
  }, 30_000)

  // 2027-01-02, the owner's yes to the third: once an hour, what Venture is connected to. It is said by the same way, and nobody else looks.
  it('what Venture is connected to is looked at by the hourly job alone, and goes the same way', () => {
    expect(naming(/system-health\/connections'/)).toEqual(['src/app/api/member-queue/route.ts'])
    const text = read('src/lib/system-health/connections.ts')
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text).not.toMatch(/'use server'|adminClient|door'|WATCH_/)
    // It reads, and changes one thing anywhere: that Meta hands its messages to our app.
    expect(text).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/)
    expect(text.match(/method: '[A-Z]+'/g)).toEqual(["method: 'POST'"])
    expect([...text.matchAll(/ask\(`([^`?]*)[^`]*`, \w+, ways, \{/g)].map((m) => m[1])).toEqual(['${at}/subscribed_apps', '${at}/subscribed_apps'])
  }, 30_000)

  // 2027-01-02, the owner's yes to all that was left ("may proceed to the end"): how long the pages took, and what broke, go the same way.
  it('how long the pages took is counted by the hourly job alone: read, and nothing changed', () => {
    expect(naming(/system-health\/pages'/)).toEqual(['src/app/api/member-queue/route.ts'])
    const text = read('src/lib/system-health/pages.ts')
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text).not.toMatch(/'use server'|adminClient|door'|WATCH_|\bfetch\(|\.(insert|update|upsert|delete|rpc)\(/)
  }, 30_000)
  it('what broke is told where Next hands it over, and nowhere else: the database is not asked, for it may be what broke', () => {
    // And by Meta's two webhooks, which answer 500 by themselves.
    expect(naming(/system-health\/faults'/)).toEqual(['src/app/api/messenger/v1/webhook/route.ts', 'src/app/api/whatsapp/v1/webhook/route.ts', 'src/instrumentation.ts'])
    const text = read('src/lib/system-health/faults.ts')
    expect(text).toMatch(/^import 'server-only'$/m)
    expect(text).not.toMatch(/'use server'|adminClient|createClient|supabase\/|door'|WATCH_|\bfetch\(|\.(path|headers|stack)\b/)
  }, 30_000)

  it('the door has one address, and the key to it is read there alone: never by a name a browser’s code would carry', () => {
    const text = read(DOOR)
    expect(text).toMatch(/^import 'server-only'$/m)
    expect([...text.matchAll(/\$\{WATCH_URL\}([^`]*)`/g)].map((m) => m[1])).toEqual(['/feed'])
    expect(text).not.toMatch(/\bfetch\(|console\.|'use server'/)
    expect(naming(/WATCH_FEED_CLIENT_(ID|SECRET)/)).toEqual([DOOR])
    expect(naming(/NEXT_PUBLIC_WATCH_(?!URL\b|PUSH_KEY\b)/)).toEqual([])
    expect(naming(/(\.|system-health)\/door'/)).toEqual([SAYS, ASKS])
  }, 30_000)
})
