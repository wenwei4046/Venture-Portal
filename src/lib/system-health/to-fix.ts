import { connectionFixes } from './connection-words'
import { faultFixes } from './fault-words'
import { jobFixes } from './job-words'
import { loadFixes } from './load-words'
import { pageFixes } from './page-words'
import type { Problem, Reading, Said, Step } from './reading'
import { affects, downNow, evidence, knownTo, names, span, stamp, type Line } from './words'

/** One thing to put right, as the Problems tab draws it. */
export interface Fix {
  key: string
  title: string
  /** How it stands, beside the title. */
  chip: string
  /** Something of Venture's is down, or customers cannot reach us; or only the watch is, and nobody would be told. */
  tone: 'danger' | 'alert'
  since: number | null
  why: string[]
  affects: string
  press: Step[]
  evidence: Line[]
  /** For the terminal. None where no code repairs it. */
  prompt: string | null
}

const README: Step = { words: 'watch/README.md › For the portal: how its key is made, and where it goes', href: null }
const WORKER: Step = { words: 'Cloudflare › Workers & Pages › venture-watch: its logs, and whether its cron still runs', href: 'https://dash.cloudflare.com' }
const PAGE_ONLY = 'This page alone. The watch checks Venture and rings all the same.'

const own = (key: string, title: string, chip: string, more: Pick<Fix, 'why' | 'affects' | 'press'> & { since?: number | null }): Fix => ({ since: null, ...more, key, title, chip, tone: 'alert', evidence: [], prompt: null })

/** `today`: what its times are told by. Once the watch has stopped looking, it was down when last seen, and no longer is known to be. */
function outage(p: Problem, { watch: { quiet } }: Said, to: number, today: number): Fix[] {
  const down = downNow(p)
  if (!down) return []
  const many = down.places.length > 1
  return [{
    key: `problem-${p.id}`,
    title: `${names(down.places)} ${quiet ? `${many ? 'were' : 'was'} down at the last check` : `${many ? 'are' : 'is'} down`}`,
    chip: quiet ? `Last check ${stamp(to, today)}` : `Down ${span(to - down.since).toLowerCase()}`,
    tone: 'danger',
    since: down.since,
    why: p.causes.map(c => c.words),
    affects: affects(p, down.places, quiet),
    press: p.causes.flatMap(c => c.press),
    evidence: evidence(p, today),
    prompt: p.prompt,
  }]
}

/**
 * What is to be put right, the most urgent first: what is down of Venture, what is everybody's before the sign-in and the longest
 * before the latest, then what customers cannot reach us through and the pages that do not open, a database that is too busy, the watch
 * itself, the other connections, what fails on a page, the slow pages, and the portal's own jobs. `answered`: when the watch last answered
 * this browser, `page` its own page, `today` what its times are told by (words.ts › stamp).
 */
export function toFix(reading: Reading, answered: number | null, page: string, today = reading.at): Fix[] {
  const { at } = reading
  if (reading.state === 'unset') {
    return [own('unset', 'Not connected to the watch yet', 'No key yet', { why: ['This page has no key to read the watch with.'], affects: PAGE_ONLY, press: [README] })]
  }
  if (reading.state === 'refused') {
    return [own('refused', 'The watch refused this page’s key', 'Refused', {
      why: ['The key has run out or was taken back, or the watch does not know it yet.'],
      affects: PAGE_ONLY,
      press: [{ words: 'Cloudflare › Zero Trust › Access controls › Service credentials: is the portal’s token still there, and until when', href: 'https://one.dash.cloudflare.com' }, README],
    })]
  }
  if (reading.state === 'silent') {
    return [own('silent', 'No answer from the watch', answered === null ? 'No answer yet' : `Last answer ${stamp(answered, today)}`, {
      why: ['Possibly the watch itself is down, or the way to it.'],
      affects: 'If Venture stops now, perhaps no phone rings.',
      press: [...(page ? [{ words: 'See whether the watch’s own page opens', href: page }] : []), WORKER],
    })]
  }
  const { problems, watch } = reading.said
  const others = [...connectionFixes(reading.said, at, today), ...faultFixes(reading.said, at, today), ...pageFixes(reading.said, at, today)]
  const everybodys = (p: Problem) => (p.parts.some(x => x.to === null && x.place !== 'auth') ? 0 : 1)
  return [
    ...problems.filter(p => !p.over).sort((a, b) => everybodys(a) - everybodys(b) || a.from - b.from).flatMap(p => outage(p, reading.said, knownTo(reading.said, at), today)),
    ...others.filter(f => f.tone === 'danger'),
    ...loadFixes(reading.said, today),
    ...(watch.quiet
      ? [own('quiet', watch.looked === null ? 'The watch has not begun checking' : 'The watch has stopped checking', watch.looked === null ? 'Not begun' : `Stopped ${span(at - watch.looked).toLowerCase()}`, {
          since: watch.looked,
          why: ['Possibly Cloudflare no longer runs it every minute.'],
          affects: 'If Venture stops now, no phone rings.',
          press: [WORKER],
        })]
      : []),
    ...(watch.phones === 0
      ? [own('phones', 'No phone would ring', 'No phone', {
          why: ['No phone is signed up for the outage alerts, or the last one can no longer be reached.'],
          affects: 'If Venture stops, nobody is told.',
          press: [{ words: 'On the phone itself: Finance app › Profile › This phone › Outage alerts', href: null }],
        })]
      : []),
    ...others.filter(f => f.tone !== 'danger'),
    ...jobFixes(reading.said, at, today),
  ]
}
