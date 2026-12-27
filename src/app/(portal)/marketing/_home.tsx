import { notFound, redirect } from 'next/navigation'
import type { User } from '@/types'
import Home from '@/components/mkt/home/Home'
import { DEFAULT_SET } from '@/lib/marketing/buddy/rules'
import { seenAs } from '@/lib/marketing/home/plan'
import { SPACE_HOME } from '@/lib/marketing/nav'
import { readBoard, readBuddy, readChatList, readHomes, readLobbyTalk } from '@/lib/marketing/server'
import { calledName } from '@/lib/marketing/shell'
import { canDo } from '@/lib/permission-actions'
import { startRead } from '@/lib/start-read'

// My Space's third view, Home (Marketing View v2, note 03): everybody's homes in one read, so that going from one to the next
// asks nobody; the team's newest messages with it.

/** `visit`: a colleague's — nobody of Marketing's, or somebody without a login, is not to be found; `chat`: one's chat with
 * them opened (`?chat=`), or the team's. */
export async function homePage(user: User, visit: string | null, chat: string | null) {
  const talk = startRead(readLobbyTalk())
  const list = startRead(readChatList())
  const buddy = startRead(readBuddy())
  // Seen as somebody else: their home, to look at — the database answers for the login that looks.
  const seen = user.viewingAs ? startRead(readBoard()) : null
  const all = await readHomes()
  let homes = all
  let mine = await buddy
  let chats = await list
  if (seen) {
    const staff = (await seen).team.find(p => p.user === user.id)?.id
    const as = staff ? seenAs(all, staff) : null
    homes = as?.homes ?? { ...all, me: { ...all.me, staff: null, first: calledName((user.name ?? '').split(/\s+/)[0]), room: null }, models: [] }
    mine = { ...mine, set: { ...DEFAULT_SET, who: as?.who ?? [], names: as?.names ?? {}, on: as?.on ?? false }, tasks: [], first: homes.me.first }
    // Nor their messages: the login's own direct ones are not theirs.
    chats = { ...chats, me: null, reviewer: false, dms: [] }
  }
  if (visit) {
    if (visit === homes.me.staff) redirect(SPACE_HOME)
    if (!homes.people.some(p => p.id === visit)) notFound()
  }
  return <Home homes={homes} chat={chats} talk={await talk} chatWith={chat} buddy={mine} seen={!!user.viewingAs} edit={!user.viewingAs && canDo(user, 'marketing', 'edit')} />
}
