import { notFound, redirect } from 'next/navigation'
import type { User } from '@/types'
import { indexBoard, isSeries, type MktBoard } from '@/lib/marketing/board'
import { messageLine, type ChatList, type ChatTask } from '@/lib/marketing/chat'
import { groupTone, toneBg } from '@/lib/marketing/groups'
import { plateColumns, weekRows } from '@/lib/marketing/my-space'
import { SPACE_HOME } from '@/lib/marketing/nav'
import { readBoard, readBuddy, readChatList, readLobby, readSpace, readTrophies, readVisit } from '@/lib/marketing/server'
import { initialOf } from '@/lib/marketing/shell'
import { canDo } from '@/lib/permission-actions'
import { startRead } from '@/lib/start-read'
import MySpace from '@/components/mkt/myspace/MySpace'
import VisitSpace from '@/components/mkt/myspace/VisitSpace'
import { MktFormer } from '@/components/mkt/shell/MktFormer'
import SpaceTools from '@/components/mkt/space/SpaceTools'

// My Space's third view, Home (Marketing View v2, note 03), still in its former dress until it is built: the board its owner
// lays out — the room, the buddies, the chat, the trophies, the lobby, Notes and Photo (⑦-1 to ⑦-5) — and a teammate's.

/** The lobby's last message, over its sender's buddies (⑦-3). */
const sayOf = (chat: ChatList) => (chat.lobby.last ? { staff: chat.lobby.last.from, text: messageLine(chat.lobby.last) } : null)

/** What a chat message may carry: the board's tasks — never a series' pattern — the latest first. */
function chatTasks(board: MktBoard): ChatTask[] {
  return board.projects
    .filter(p => !isSeries(p) && p.trackId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40)
    .map(p => ({ id: p.id, track: p.trackId, title: p.title }))
}

/** A teammate's (⑦-4 — the lobby's buddies lead there). */
export async function visitPage(user: User, staff: string) {
  const [board, mates, visit, chat] = await Promise.all([readBoard(), readLobby(), readVisit(staff), readChatList()])
  if (staff === board.me) redirect(SPACE_HOME)
  // Nobody to visit: off Marketing's roster, or without a login.
  if (!visit) notFound()
  return (
    <MktFormer key={staff} title="My Space" short="Home" tools={<SpaceTools at="home" />} always>
      <VisitSpace
        visit={visit}
        letter={initialOf(visit.first)}
        avatarBg={toneBg(groupTone(visit.title))}
        lobby={mates}
        me={board.me}
        canChat={canDo(user, 'marketing', 'edit') && !!chat.me}
        say={sayOf(chat)}
      />
    </MktFormer>
  )
}

/** One's own; `chatWith`: its chat opened on a teammate (⑦-3 — a visit's *💬 Message*). */
export async function homePage(user: User, chatWith: string | null) {
  const space = startRead(readSpace())
  const trophies = startRead(readTrophies())
  const buddy = startRead(readBuddy())
  const mates = startRead(readLobby())
  const chat = startRead(readChatList())
  const board = await readBoard()
  const me = indexBoard(board).person(board.me)
  const first = me?.first || (user.name ?? '').split(/\s+/)[0] || 'there'
  return (
    <MktFormer key="home" title="My Space" short="Home" tools={<SpaceTools at="home" />} always>
      <MySpace
        name={me?.full || user.name || 'Marketing'}
        role={me ? me.role || me.title : null}
        letter={initialOf(first)}
        avatarBg={me ? toneBg(groupTone(me.title)) : toneBg('manager')}
        first={first}
        week={weekRows(plateColumns(board, board.me, new Date()), board.today)}
        canEdit={canDo(user, 'marketing', 'edit')}
        space={await space}
        trophies={await trophies}
        buddy={await buddy}
        lobby={await mates}
        me={board.me}
        chat={await chat}
        chatWith={chatWith}
        chatTasks={chatTasks(board)}
      />
    </MktFormer>
  )
}
