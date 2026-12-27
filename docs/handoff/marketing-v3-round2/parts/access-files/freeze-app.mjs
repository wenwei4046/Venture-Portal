// A tiny app of the same Next, its prefetch settings the portal's: what keeps a click on a link from moving. No database, no env.
import fs from 'node:fs'
import path from 'node:path'
const ROOT = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/zz-freeze'
const put = (f, s) => { const p = path.join(ROOT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s) }
put('package.json', '{ "name": "zz-freeze", "private": true, "version": "0.0.0" }\n')
put('next.config.mjs', `export default { experimental: { staleTimes: { dynamic: 300, static: 300 } }, turbopack: { root: ${JSON.stringify(path.dirname(ROOT))} } }\n`)
put('app/layout.jsx', `import Menu from './menu'
export default function Layout({ children }) { return <html><body><Menu />{children}</body></html> }
`)
put('app/menu.jsx', `'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
export default function Menu() {
  const router = useRouter()
  return <nav>
    <Link id="overview" href="/perf" onMouseEnter={() => setTimeout(() => router.prefetch('/perf', { kind: 'full' }), 120)}>Overview</Link>
    <Link id="social" href="/perf/social">Social</Link>
    <Link id="slow" href="/perf/slow">Slow</Link>
  </nav>
}
`)
put('app/page.jsx', `export default function Home() { return <p id="home">home</p> }\n`)
put('app/perf/loading.jsx', `export default function Loading() { return <p id="skeleton">loading</p> }\n`)
put('app/perf/part.jsx', `'use client'
import { Suspense, use } from 'react'
const Late = ({ what }) => <b id="late">{use(what)}</b>
export default function Part({ what }) { return <Suspense fallback={<i id="wait">wait</i>}><Late what={what} /></Suspense> }
`)
put('app/perf/page.jsx', `import Part from './part'
export const dynamic = 'force-dynamic'
/** Overview: its shell at once, a part six seconds later (Meta). */
export default async function Page() { await new Promise(r => setTimeout(r, 200)); return <main id="is-overview"><h1>Overview</h1><Part what={new Promise(r => setTimeout(() => r('figures ' + Date.now()), 6000))} /></main> }
`)
put('app/perf/social/page.jsx', `import Again from './again'
import Part from '../part'
import { again } from './actions'
export const dynamic = 'force-dynamic'
export default async function Page() { await new Promise(r => setTimeout(r, 200)); return <main id="is-social"><h1>Social</h1><Again again={again} /><Part what={Promise.resolve('posts ' + Date.now())} /></main> }
`)
put('app/perf/social/actions.js', `'use server'
import { refresh } from 'next/cache'
/** Read again, while the database stands still. */
export async function again(ms) { await new Promise(r => setTimeout(r, ms)); refresh() }
`)
put('app/perf/social/again.jsx', `'use client'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
export default function Again({ again }) {
  const [busy, start] = useTransition()
  const router = useRouter()
  return <>
    <button id="again" onClick={() => start(() => again(6000))}>{busy ? 'busy' : 'again'}</button>
    <button id="days" onClick={() => start(() => router.replace('/perf/slow'))}>days</button>
    <button id="plain" onClick={() => { void again(6000) }}>plain</button>
    <button id="refresh" onClick={() => router.refresh()}>refresh</button>
  </>
}
`)
put('app/perf/slow/page.jsx', `export const dynamic = 'force-dynamic'
export default async function Page() { await new Promise(r => setTimeout(r, 6000)); return <main id="is-slow"><h1>Slow</h1></main> }
`)
console.log('written')
