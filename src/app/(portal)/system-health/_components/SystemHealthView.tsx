'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { HvPage, PageHead, btn } from '@/components/hrv/kit'
import { Tabs, useTabParam } from '@/components/hrv/tabs'
import { StatCard, StatCards } from '@/components/sheet/StatCard'
import type { Reading, Said } from '@/lib/system-health/reading'
import { toFix } from '@/lib/system-health/to-fix'
import { day, inAll, knownTo, names, span, stamp, versionsSince, WATCH_BEGAN } from '@/lib/system-health/words'
import HistoryTab from './HistoryTab'
import ProblemsTab from './ProblemsTab'
import StatusTab from './StatusTab'
import { useLastAnswer, useOld } from './useReading'
import s from './system-health.module.css'

const TABS = ['problems', 'status', 'history'] as const

/** How long in all, and of how many: where only the latest were read, not since the watch began. */
function stopped(said: Said, at: number): string {
  if (!said.problems.length) return `Since ${day(WATCH_BEGAN)}`
  const long = span(inAll(said.problems, knownTo(said, at)))
  return said.more ? `${long}, the latest ${said.problems.length}` : `${long}, since ${day(WATCH_BEGAN)}`
}

/**
 * One reading of the watch, and three ways to look at it: no tab asks again, and nothing here asks by itself. So what is green is
 * green for three minutes from the watch's last look, and then only says when that was — *Check again* asks anew.
 */
export default function SystemHealthView({ reading, watchPage }: {
  reading: Reading
  /** The watch's own page, which opens when Venture does not. Empty: not known here. */
  watchPage: string
}) {
  const router = useRouter()
  const [tab, go] = useTabParam(TABS, 'problems')
  const [asking, start] = useTransition()
  const { at } = reading
  const said = reading.state === 'said' ? reading.said : null
  const looked = said?.watch.looked ?? null
  // What is well is so by the watch's last look; that it has stopped looking, by when it was asked.
  const since = useOld(at, said?.watch.quiet ? at : looked ?? at)
  const old = since !== null
  const today = since ?? at
  const seen = stamp(looked ?? at, today)
  const fixes = toFix(reading, useLastAnswer(reading), watchPage, today)
  const down = said?.places.filter(p => p.now === 'down').map(p => p.place) ?? []
  const known = said !== null && !old && !said.watch.quiet

  return (
    <HvPage>
      <PageHead
        eyebrow="Setting"
        title="System Health"
        right={
          <div className={s.asked}>
            {reading.state === 'unset' ? null : <span className={s.time} data-old={old || undefined}>As of {stamp(at, today)}</span>}
            <button type="button" className={btn('outline')} disabled={asking} onClick={() => start(() => router.refresh())}>{asking ? 'Checking…' : 'Check again'}</button>
            {watchPage ? <a className={btn('outline')} href={watchPage} target="_blank" rel="noopener noreferrer">Open the watch ↗</a> : null}
          </div>
        }
      />
      <StatCards label="System Health">
        {known ? (
          <StatCard label="Venture now" value={down.length ? 'Down' : 'Up'} note={down.length ? names(down) : `At ${seen}`} icon={down.length ? 'alert' : 'check'} tone={down.length ? 'danger' : 'ledger'} />
        ) : (
          <StatCard label="Venture now" value="Unknown" note={looked === null ? 'No reading' : `Last known ${seen}`} icon="clock" />
        )}
        <StatCard
          label="Times stopped" icon="alert"
          value={said ? `${said.problems.length}${said.more ? '+' : ''}` : '—'}
          note={!said ? 'No reading' : stopped(said, at)}
        />
        <StatCard
          label="Last new version" icon="upload"
          value={said?.releases.length ? stamp(said.releases[0], today) : '—'}
          note={said ? `${said.releases.length} since ${day(versionsSince(at))}` : 'No reading'}
        />
        <StatCard label="Phones that ring" icon="send" value={said ? said.watch.phones : '—'} note={said ? 'If Venture stops' : 'No reading'} tone={said?.watch.phones === 0 ? 'alert' : 'default'} />
      </StatCards>
      <Tabs label="System Health" active={tab} onSelect={key => go(key as (typeof TABS)[number])} items={[{ key: 'problems', label: 'Problems', count: fixes.length || null }, { key: 'status', label: 'Status' }, { key: 'history', label: 'History' }]} />
      {tab === 'problems' ? <ProblemsTab fixes={fixes} old={old} seen={seen} today={today} /> : null}
      {tab === 'status' ? <StatusTab reading={reading} old={old} today={today} /> : null}
      {tab === 'history' ? <HistoryTab reading={reading} today={today} /> : null}
    </HvPage>
  )
}
