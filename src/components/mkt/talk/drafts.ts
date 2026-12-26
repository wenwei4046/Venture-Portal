// What is typed in a comment and not sent waits with its part (note 07): while another conversation or the list of all of them is
// looked at, on another page, and when the page is loaded again — F5, a new release. This tab's own, each login's by itself.

const MOST = 60
const place = (who: string) => `mkt-talk:${who}`
let now: { who: string; words: Record<string, string> } = { who: '', words: {} }

function of(who: string): Record<string, string> {
  if (now.who === who) return now.words
  let kept: Record<string, string> = {}
  try {
    const was: unknown = JSON.parse(sessionStorage.getItem(place(who)) ?? 'null')
    if (was && typeof was === 'object') kept = Object.fromEntries(Object.entries(was).filter((e): e is [string, string] => typeof e[1] === 'string'))
  } catch { /* a private window: it stays while the page does */ }
  // Typed before one knew who is there: theirs.
  now = { who, words: { ...kept, ...(now.who ? {} : now.words) } }
  return now.words
}

export const draftOf = (who: string, key: string) => of(who)[key] ?? ''
export function keepDraft(who: string, key: string, words: string) {
  const { [key]: _, ...rest } = of(who)
  now = { who, words: words ? Object.fromEntries([...Object.entries(rest), [key, words]].slice(-MOST)) : rest }
  if (!who) return
  try {
    if (Object.keys(now.words).length) sessionStorage.setItem(place(who), JSON.stringify(now.words))
    else sessionStorage.removeItem(place(who))
  } catch { /* a full one: it stays while the page does */ }
}
/** For tests. */
export const forgetDrafts = () => { now = { who: '', words: {} } }
