// A manager works for a colleague (Loo, 27 Dec 2026: "manager 和 assistant manager 可以帮同事按"): for whom stands in the address —
// `?for=<staff>`, on their My Space and on a task's page —, so that a refresh, Back, a second window and a phone keep it. Whether
// one may is the page's to say (Marketing · Manage), and the database's again (`mkt_press_for`, mig 20261227233000). Pure.

export const HELP = 'for'
/** Whoever is named there — a staff id: a page looks them up on the team. */
export const helpIn = (v: unknown): string | null => (typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null)

/** An address with whom one works for put into it — null: taken out of it. Whatever else stands in it stays. */
export function withHelp(href: string, who: string | null): string {
  const [, path, search = '', hash = ''] = /^([^?#]*)(?:\?([^#]*))?(#.*)?$/.exec(href) ?? []
  const q = new URLSearchParams(search)
  if (who) q.set(HELP, who)
  else q.delete(HELP)
  return `${path ?? href}${q.size ? `?${q}` : ''}${hash}`
}

/** The way back from a task, in the hands the task is in: a colleague's space is worked in as long as the task is worked on for that
 * same person, and only looked at once it is not. Any other page stays as it was. */
export function backIn(href: string, who: string | null): string {
  const [path, search = ''] = href.split('?')
  if (path.startsWith('/marketing/projects/')) return withHelp(href, who)
  const whose = helpIn(new URLSearchParams(search).get('who'))
  return path === '/marketing' && whose ? withHelp(href, who === whose ? who : null) : href
}
