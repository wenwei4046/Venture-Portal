import Overview from '@/components/mkt/perf/Overview'
import { slimFeed } from '@/lib/marketing/ads-feed'
import { overviewData, stretch } from './data'

export const dynamic = 'force-dynamic'

/** LOCAL ONLY: Overview with the cards that are open — ?cards=ads,products,social, any of them, none. */
export default async function Sample({ searchParams }: { searchParams: Promise<{ cards?: string; at?: string }> }) {
  const { cards = 'ads,products,social', at } = await searchParams
  const has = (c: string) => cards.split(',').includes(c)
  const d = overviewData()
  const o = { ...(at === 'long' ? stretch(d.outlets) : d.outlets), noOrders: null, readAt: null }
  o.outlets = o.outlets.map(x => ({ ...x, unsaid: [] }))
  const last = { from: '2026-01-01', to: '2026-12-25' }
  async function again() { 'use server' }
  return (
    <Overview days={{ from: '2026-12-01', to: '2026-12-25' }} today="2026-12-25" first="2026-01-01" span={last} gone={null} near={null}
      read={Promise.resolve({ at: Date.parse('2026-12-25T11:10:00Z'), missing: false })}
      outlets={Promise.resolve(has('products') ? o : { ...o, goods: null })} products={has('products')}
      ads={has('ads') ? Promise.resolve(slimFeed(d.ads)) : null} social={has('social') ? Promise.resolve({ ...d.social, tasksMissing: false, readAt: null, from: '2026-11-01' } as never) : null} onAgain={again} />
  )
}
