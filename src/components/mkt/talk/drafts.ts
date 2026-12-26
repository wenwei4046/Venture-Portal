// What is typed in a comment and not sent waits with its part (note 07): while another conversation or the list of all of them is
// looked at, on another page, and when the page is loaded again — F5, a new release. This tab's own, each login's by itself. One
// that was sent and whose answer was lost keeps the ids it went under: sent again, it is there once.

const MOST = 60
const place = (who: string) => `mkt-talk:${who}`
export interface TalkIds { thread: string; say: string }
interface Draft { words: string; ids?: TalkIds }
const isDraft = (v: unknown): v is Draft => !!v && typeof v === 'object' && 'words' in v && typeof v.words === 'string'
let now: { who: string; words: Record<string, Draft> } = { who: '', words: {} }

function of(who: string): Record<string, Draft> {
  if (now.who === who) return now.words
  let kept: Record<string, Draft> = {}
  try {
    const was: unknown = JSON.parse(sessionStorage.getItem(place(who)) ?? 'null')
    if (was && typeof was === 'object') kept = Object.fromEntries(Object.entries(was).filter((e): e is [string, Draft] => isDraft(e[1])))
  } catch { /* a private window: it stays while the page does */ }
  // Typed before one knew who is there: theirs.
  now = { who, words: { ...kept, ...(now.who ? {} : now.words) } }
  return now.words
}

export const draftOf = (who: string, key: string) => of(who)[key]?.words ?? ''
/** What it was sent under, its answer lost. */
export const idsOf = (who: string, key: string): TalkIds | null => of(who)[key]?.ids ?? null
/** `ids`: it was sent under them and nobody knows whether it came; they stay with it, however it is changed, until it is sent or gone. */
export function keepDraft(who: string, key: string, words: string, ids?: TalkIds) {
  const { [key]: was, ...rest } = of(who)
  now = { who, words: words ? Object.fromEntries([...Object.entries(rest), [key, { words, ids: ids ?? was?.ids }]].slice(-MOST)) : rest }
  if (!who) return
  try {
    if (Object.keys(now.words).length) sessionStorage.setItem(place(who), JSON.stringify(now.words))
    else sessionStorage.removeItem(place(who))
  } catch { /* a full one: it stays while the page does */ }
}
/** For tests. */
export const forgetDrafts = () => { now = { who: '', words: {} } }
