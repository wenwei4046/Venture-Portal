import { describe, expect, it } from 'vitest'
import {
  anyUnread, chatExtraFromRow, chatListFromRow, chatMessageFromRow, chatThreadFromRow, chatTime, isNote, messageLine, peerPreview, peersInOrder, saidOn, threadAgain,
  tidyMessage, type ChatPeer, type ChatThread,
} from './chat'

// 2026-10-24 — ⑦-3: My Space's chat — the lobby's thread and direct messages (the user's answers 35, 36, 37 and 39), as
// the tile draws them. The database's side: tests/member-sql/validate-marketing-chat.mjs.

const MEI = '00000000-0000-4000-8000-000000000012', ALI = '00000000-0000-4000-8000-000000000013', SITI = '00000000-0000-4000-8000-000000000015'
const msg = (id: number, from: string, body: string | null, project: unknown = null, at = '2026-10-24T01:12:00Z') => ({ id, from, first: 'Mei', body, project, at })
const peer = (staff: string, first: string, last: ReturnType<typeof msg> | null, unread = false): ChatPeer => ({
  staff, first, title: null, avatarPath: null, last: last && chatMessageFromRow(last), unread,
})

describe('read from the database', () => {
  it('the list: the caller, the lobby’s last message, each teammate’s last — whatever came in, by its keys', () => {
    const list = chatListFromRow({
      me: ALI,
      lobby: { last: msg(4, MEI, 'Who has the moodboard?'), unread: true },
      dms: [
        { staff: MEI, first: 'Mei', title: 'VIDEOGRAPHER', avatarPath: 'space/a/me.png', last: msg(3, MEI, null, { id: 'p1', track: 'TSK-CAR-2610-004', title: 'Price banner' }), unread: true },
        { staff: SITI, first: 'Siti', last: null },
        { first: 'Nobody' }, 'x',
      ],
    })
    expect(list.me).toBe(ALI)
    expect(list.lobby).toEqual({ last: { id: 4, from: MEI, first: 'Mei', body: 'Who has the moodboard?', project: null, at: '2026-10-24T01:12:00Z' }, unread: true })
    expect(list.dms.map(d => [d.first, d.title, d.avatarPath, d.last?.project?.track ?? null, d.unread])).toEqual([
      ['Mei', 'VIDEOGRAPHER', 'space/a/me.png', 'TSK-CAR-2610-004', true], ['Siti', null, null, null, false],
    ])
    expect(chatListFromRow(null)).toEqual({ me: null, reviewer: false, lobby: { last: null, unread: false }, dms: [] })
  })

  it('a full-access title’s own login may open a chat on a complaint (⑦-3b) — only when the database says so, in so many words', () => {
    expect(chatListFromRow({ me: null, reviewer: true }).reviewer).toBe(true)
    expect(chatListFromRow({ me: ALI, reviewer: 'yes' }).reviewer).toBe(false)
    expect(chatListFromRow({ me: ALI }).reviewer).toBe(false)
  })

  it('a message has words or a task — or it is no message; a thread, oldest first, whether more remain', () => {
    expect(chatMessageFromRow(msg(1, MEI, null))).toBeNull()
    expect(chatMessageFromRow({ id: '7', from: MEI, body: 'hi', at: '' })?.id).toBe(7)
    expect(chatThreadFromRow({ with: 'lobby', messages: [msg(1, MEI, 'a'), msg(2, ALI, null), msg(3, ALI, 'b')], more: true }))
      .toEqual({ with: 'lobby', messages: [chatMessageFromRow(msg(1, MEI, 'a')), chatMessageFromRow(msg(3, ALI, 'b'))], more: true })
    expect(chatThreadFromRow(null)).toBeNull()
  })
})

// 2026-12-27 — the buddies' Home (Marketing View v2, note 03; mig 20261227130000).
describe('what goes to the chat by itself', () => {
  const PATH = 'space/00000000-0000-4000-8000-0000000000aa/photo.webp'
  it('a sticker, a photo, a snack given, a home liked — each with its words for whoever reads words alone', () => {
    expect(chatMessageFromRow({ ...msg(1, MEI, 'Hi'), data: { stick: 'wave', pet: 'snake' } })).toMatchObject({ body: 'Hi', extra: { kind: 'stick', stick: 'wave', pet: 'snake' } })
    expect(chatExtraFromRow({ photo: PATH, w: 864, h: 622, of: ALI })).toEqual({ kind: 'photo', path: PATH, w: 864, h: 622, of: ALI })
    expect(chatExtraFromRow({ photo: PATH })).toEqual({ kind: 'photo', path: PATH, w: 1, h: 1, of: null })
    expect(chatExtraFromRow({ fed: ALI, pet: 'dog', food: 'cake' })).toEqual({ kind: 'fed', staff: ALI, pet: 'dog', food: 'cake' })
    expect(chatExtraFromRow({ liked: ALI })).toEqual({ kind: 'liked', staff: ALI })
  })
  it('what it does not know is words, no more: a picture from elsewhere, an animal there is not', () => {
    for (const data of [null, 'x', {}, { stick: 'dance', pet: 'dog' }, { stick: 'wave', pet: 'cat' }, { photo: 'https://x.my/a.webp' }, { photo: 'mine/a/b.webp' }, { fed: ALI, pet: 'dog', food: 'sushi' }]) expect(chatExtraFromRow(data)).toBeNull()
    expect(chatMessageFromRow({ ...msg(2, MEI, 'Hi'), data: { stick: 'dance' } })).not.toHaveProperty('extra')
  })
  it('a snack and a heart are a line in the middle, a sticker is somebody’s', () => {
    const of = (data: unknown) => isNote(chatMessageFromRow({ ...msg(1, MEI, 'x'), data })!)
    expect([of({ liked: ALI }), of({ fed: ALI, pet: 'dog', food: 'cake' }), of({ stick: 'wave', pet: 'dog' }), of(null)]).toEqual([true, true, false, false])
  })
  it('said on by the same person within some minutes goes without their name again — not after a note, not after somebody else', () => {
    const m = (id: number, from: string, at: string, data: unknown = null) => chatMessageFromRow({ ...msg(id, from, 'x', null, at), data })!
    const first = m(1, MEI, '2026-12-27T01:00:00Z')
    expect(saidOn(first, m(2, MEI, '2026-12-27T01:02:00Z'))).toBe(true)
    expect(saidOn(undefined, first)).toBe(false)
    expect(saidOn(first, m(2, ALI, '2026-12-27T01:00:30Z'))).toBe(false)
    expect(saidOn(first, m(2, MEI, '2026-12-27T05:00:00Z'))).toBe(false)
    expect(saidOn(m(1, MEI, '2026-12-27T01:00:00Z', { liked: ALI }), m(2, MEI, '2026-12-27T01:00:30Z'))).toBe(false)
  })
  it('read again, what was read before the newest fifty stays; what one just sent too', () => {
    const t = (ids: number[], more = false): ChatThread => ({ with: 'lobby', more, messages: ids.map(id => chatMessageFromRow(msg(id, MEI, String(id)))!) })
    const ids = (x: ChatThread) => x.messages.map(m => m.id)
    expect(ids(threadAgain(undefined, t([3, 4])))).toEqual([3, 4])
    const read = threadAgain(t([1, 2, 3, 4], false), t([3, 4, 5], true))
    expect([ids(read), read.more]).toEqual([[1, 2, 3, 4, 5], false])
    // Sent here a moment ago, by the time an older answer lands.
    expect(ids(threadAgain(t([3, 4, 6]), t([3, 4, 5])))).toEqual([3, 4, 5, 6])
  })
  it('more came than one reading brings: no hole between the two — the newest fifty, and *Earlier* for the rest', () => {
    const t = (from: number, to: number, more = true): ChatThread => ({ with: 'lobby', more, messages: Array.from({ length: to - from + 1 }, (_, i) => chatMessageFromRow(msg(from + i, MEI, 'x'))!) })
    const span = (x: ChatThread) => [x.messages[0].id, x.messages.at(-1)?.id, x.messages.length, x.more]
    // Eighty came while the page was hidden: thirty of them are in neither.
    const read = threadAgain(undefined, t(1, 50, false))
    expect(span(threadAgain(read, t(81, 130)))).toEqual([81, 130, 50, true])
    // They meet in one message: nothing is missing, and nothing older remains.
    expect(span(threadAgain(read, t(50, 99)))).toEqual([1, 99, 99, false])
    // What one sent oneself stands there at once, though others came before it that are not here yet: no proof that they meet.
    const sent = { ...read, messages: [...read.messages, ...t(90, 90).messages] }
    expect(span(threadAgain(sent, t(81, 130)))).toEqual([81, 130, 50, true])
    // An older answer that lands later takes nothing back.
    const after = threadAgain(threadAgain(read, t(20, 69)), t(18, 67))
    expect([span(after), after.upTo]).toEqual([[1, 69, 69, false], 69])
  })
})

describe('the list as drawn', () => {
  it('unread first, then the latest, then those never begun — by name', () => {
    const order = peersInOrder([
      peer(SITI, 'Siti', null), peer('a', 'Aina', null), peer(MEI, 'Mei', msg(3, MEI, 'old')), peer(ALI, 'Ali', msg(9, ALI, 'new')),
      peer('z', 'Zack', msg(2, 'z', 'hey'), true),
    ])
    expect(order.map(p => p.first)).toEqual(['Zack', 'Ali', 'Mei', 'Aina', 'Siti'])
  })

  it('a chat’s second line: the last message — “You: …” when it is one’s own, a task by its title — or none yet', () => {
    expect(peerPreview(peer(MEI, 'Mei', msg(3, MEI, 'Can you check?')), ALI)).toBe('Can you check?')
    expect(peerPreview(peer(MEI, 'Mei', msg(3, ALI, '👋')), ALI)).toBe('You: 👋')
    expect(peerPreview(peer(MEI, 'Mei', msg(3, MEI, null, { id: 'p', track: 'TSK-1', title: 'Price banner' })), ALI)).toBe('📎 Price banner')
    expect(peerPreview(peer(MEI, 'Mei', null), ALI)).toBe('No messages yet')
    expect(messageLine({ body: null, project: { id: 'p', track: 'TSK-1', title: '' } })).toBe('📎 TSK-1')
  })

  it('the dots: a direct chat unread, the lobby unread', () => {
    const list = chatListFromRow({ me: ALI, lobby: { last: null, unread: false }, dms: [{ staff: MEI, first: 'Mei', unread: true }] })
    expect(anyUnread(list)).toEqual({ dms: true, lobby: false })
  })
})

describe('when, and what is sent', () => {
  it('by the office’s clock: the time today, the weekday this past week, the date before', () => {
    const now = new Date('2026-10-24T06:00:00Z') // 14:00 in the office, a Saturday
    expect(chatTime('2026-10-24T01:12:00Z', now)).toBe('09:12')
    expect(chatTime('2026-10-23T17:30:00Z', now)).toBe('01:30') // after midnight in the office: today
    expect(chatTime('2026-10-23T08:00:00Z', now)).toBe('Fri 16:00')
    expect(chatTime('2026-10-18T08:00:00Z', now)).toBe('Sun 16:00')
    expect(chatTime('2026-10-17T08:00:00Z', now)).toBe('17 Oct') // a week ago: its date
    expect(chatTime('', now)).toBe('')
  })

  it('one line, tidied, 1,000 characters at most — nothing to send when it is blank', () => {
    expect(tidyMessage('  Who has the\n  moodboard?  ')).toBe('Who has the moodboard?')
    expect(tidyMessage(' \n ')).toBeNull()
    expect(tidyMessage('x'.repeat(1200))).toHaveLength(1000)
  })
})
