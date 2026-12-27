'use client'

import { LOBBY } from '@/lib/marketing/chat'
import type { MktNotice } from '@/lib/marketing/shell'
import { talkHref } from '@/lib/marketing/talk'
import { writeMktTalk } from '@/lib/marketing/talk-actions'
import { readNotices } from '@/lib/push/actions'
import { noticeUrl } from '@/lib/push/notices'
import { openChat } from '../home/open-chat'
import { askCounts, onlyLooking, openTalk, readNow } from '../talk/store'

// A line of the bell, followed: from the bell itself (MktNotices.tsx), and from the buddy that came with it (buddy/news.ts). It is read
// with the press, and leads to the very place it is about: the comment on its part, the team's chat, the stage in hand, the payment
// request.

export type Line = MktNotice & { ids: readonly string[] }
type Way = Pick<MktNotice, 'talk' | 'type' | 'ref' | 'refKind'>

/** The stage in hand of a task's page. */
const NOW = '#now'
export const noticeHref = (n: Way) =>
  n.talk ? talkHref(n.talk.code, n.talk.thread)
    : !n.ref ? '/marketing'
      : noticeUrl({ refKind: n.refKind, refId: n.ref }, 'hr') + (n.refKind === 'mkt_project' && n.type !== 'chat' ? NOW : '')

/** Its place is on the screen: opened there. False: its address leads to it. */
export const openHere = (n: Way): boolean => (n.talk ? openTalk(n.talk.code, n.talk.thread) : n.type === 'chat' && openChat(LOBBY))

/** Read, a comment on its page and on its row too: as far as its line shows, for more may have been said since. `took`: those the database has. */
export function readLines(lines: readonly Line[], took: (ids: readonly string[]) => void) {
  if (!lines.length || onlyLooking()) return
  const mark = (of: readonly Line[], sent: Promise<{ ok: boolean }>) => sent.then(r => {
    if (r.ok) took(of.flatMap(n => n.ids))
    return r.ok
  }, () => false)
  const rest = lines.filter(n => !n.talk)
  if (rest.length) void mark(rest, readNotices(rest.flatMap(n => n.ids)))
  const talks = lines.flatMap(n => n.talk ?? [])
  if (!talks.length) return
  readNow(talks)
  void mark(lines.filter(n => n.talk), writeMktTalk({ do: 'read', says: talks.map(t => t.say) })).then(ok => { if (ok) void askCounts(true) })
}
