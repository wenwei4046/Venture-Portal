import 'server-only'
import { after } from 'next/server'
import { unstable_cache } from 'next/cache'
import { pages } from '@/lib/leads/ad-spend-server'
import { GRAPH_VERSION } from '@/lib/whatsapp/send'
import { daysFrom, type DaysRead } from './spend-merge'

/**
 * What Meta answered, kept in Next's data cache — whole, or not at all (27 Dec 2026, the user: "Meta busy 时 Social Media 从 55,892
 * 掉到 15,246，还显示红色 ↓47%"). *Read again* lets go of what is kept, and Meta was busy: half of the answer came, was shown as if
 * it were all, and kept so. Now
 *  - an answer some of which Meta was too busy to give is kept by nobody, and
 *  - the last whole one stands under a key of its own that *Read again* does not let go of: refused, late or not whole, that is
 *    what the page has, with the hour it is of. Without one, what came, and what did not is said.
 *
 * Next also lets go by path, tag or no tag, of what a page of that path reads. So no write may revalidate the root layout
 * (`meta-kept.test.ts`); and `/report`, which a price list, a story or a sheet's sync revalidates, may stand without a last
 * answer until it has asked again: it has the database's copy then, as before there was one.
 */

/** What Meta would not give, in its own words; `passing`: asked later it may (`pages`). */
export class MetaRefusal extends Error {
  constructor(why: string, readonly passing: boolean) { super(why) }
}
/** Meta's rows for a question of its Graph; refused, thrown: what is thrown is kept by nobody. */
export async function graphRows<T>(path: string, token: string, max?: number): Promise<T[]> {
  const got = await pages<T>(`https://graph.facebook.com/${GRAPH_VERSION}/${path}`, token, fetch, max)
  if (!got.ok) throw new MetaRefusal(got.reason, got.passing)
  return got.rows
}

interface Kept<T> { got: T; at: number }
/** Some of it did not come. What did is not the log's to print. */
class NotWhole<T> extends Error {
  readonly #part: T
  constructor(part: T, why: string) {
    super(why)
    this.#part = part
  }
  get part(): T { return this.#part }
}

/** The last whole answer: handed one it keeps it — asked from inside the read that is kept, Next writes it over whatever stands
 * there —, handed none it gives what it has, or throws. One function: its own text is part of the key. */
const lastOf = <T>(key: readonly string[], whole: Kept<T> | null): Promise<Kept<T>> =>
  unstable_cache(async () => {
    if (!whole) throw new Error('Nothing whole is kept of it yet.')
    return whole
  }, ['meta-last-v1', ...key], { revalidate: whole ? 1 : false })()

export interface MetaAsk<T> {
  /** What is asked, and of which days. */
  key: readonly string[]
  /** The same without the days that move on, so that tomorrow finds it. */
  last: readonly string[]
  /** Seconds it is kept, and the tag it is let go by. */
  keep: number
  tag: string
  /** Milliseconds the page waits. */
  wait: number
  read: () => Promise<T>
  /** What of it Meta was too busy to give, in its own words; null when it is whole. */
  lacks?: (got: T) => string | null
}
/** `late`: Meta did not answer just now — `why` — and this is the last it said. Nothing: it never did. */
export type MetaSaid<T> = { got: T; at: number; late: boolean; why: string | null } | { got: null; at: null; late: false; why: string }

/** Refused, it is not asked again within the minute: a Meta that is busy is made busier by every question. */
const QUIET_MS = 60_000
const quiet = new Map<string, { until: number; said: MetaSaid<unknown> }>()
const IN_TIME = 'Meta did not answer in time.'

/** Never throws. What is late carries on behind the answer, and the next to open the page has it. */
export async function metaKept<T>({ key, last, keep, tag, wait, read, lacks }: MetaAsk<T>): Promise<MetaSaid<T>> {
  const id = key.join(' | ')
  const had = quiet.get(id)
  if (had && Date.now() < had.until) return had.said as MetaSaid<T>
  const asked = unstable_cache(async (): Promise<Kept<T>> => {
    const got = await read()
    const why = lacks?.(got)
    if (why) throw new NotWhole(got, why)
    const whole = { got, at: Date.now() }
    await lastOf(last, whole)
    return whole
  }, [...key], { revalidate: keep, tags: [tag] })()
  try { after(asked.catch(() => undefined)) } catch { /* outside a request: it just runs */ }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const whole = await Promise.race([asked, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error(IN_TIME)), wait) })])
    return { ...whole, late: false, why: null }
  } catch (e) {
    const why = e instanceof Error ? e.message : 'Meta did not answer.'
    const before = await lastOf<T>(last, null).catch(() => null)
    const said: MetaSaid<T> = before ? { ...before, late: true, why } : e instanceof NotWhole ? { got: e.part as T, at: Date.now(), late: false, why: null } : { got: null, at: null, late: false, why }
    if (why !== IN_TIME) {
      const now = Date.now()
      for (const [k, q] of quiet) if (now >= q.until) quiet.delete(k)
      quiet.set(id, { until: now + QUIET_MS, said })
    }
    return said
  } finally {
    clearTimeout(timer)
  }
}

/**
 * An account's days, each stretch (`spendRanges`) an answer of its own. The stretches move on every day, so one that is refused is
 * made of the days the account's last answers have (`daysFrom`); what none of them has did not come. A last answer is known by its
 * month: the stretches are whole ones, never cut to the days somebody wants. `whys`: of the last days, and
 * of those that did not come — older ones an earlier answer has whole are as good as new.
 */
export async function metaDays<R extends { day: string }>(name: string, account: string, ranges: readonly { kind: 'recent' | 'old'; since: string; until: string }[], { keep, tags, wait, read }: {
  keep: (until: string) => number
  tags: Record<'recent' | 'old', string>
  wait: number
  read: (since: string, until: string) => Promise<R[]>
}): Promise<{ days: DaysRead<R>[]; whys: string[] }> {
  const said = await Promise.all(ranges.map(({ kind, since, until }) => metaKept({
    key: [name, account, since, until], last: [name, account, kind === 'recent' ? kind : since.slice(0, 7)], keep: keep(until), tag: tags[kind], wait,
    read: async () => ({ since, until, rows: await read(since, until) }),
  })))
  const lasts = said.flatMap(x => (x.late ? [{ ...x.got, at: x.at }] : []))
  const each = ranges.map((r, i): DaysRead<R>[] => { const x = said[i]; return x.got && !x.late ? [{ ...x.got, at: x.at, late: false }] : daysFrom(r, lasts) })
  return { days: each.flat(), whys: [...new Set(said.flatMap((x, i) => (x.why && (ranges[i].kind === 'recent' || each[i].some(d => !d.rows)) ? [x.why] : [])))] }
}
