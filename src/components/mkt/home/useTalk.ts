'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flash } from '@/components/hrv/toast'
import { readMktChat, sendMktChat } from '@/lib/marketing/actions'
import { CHAT_MAX, CHAT_POLL_MS, LOBBY, threadAgain, tidyMessage, type ChatList, type ChatMessage, type ChatThread } from '@/lib/marketing/chat'
import { readChatListNow, readChatThread } from '@/lib/marketing/chat-read'
import { toSend } from '../frame/things'
import { MINUTE, usePulse } from '../shell/pulse'
import { countAgain } from '../shell/useMktShell'
import { setUnsent, useUnsent, type Sending } from './unsent'

// The team chat's state (⑦-3; Marketing View v2, note 03): the team's thread and one's direct messages, read again as somebody
// writes — the database says so to Marketing's people (shell/pulse.ts); to whoever only reads along it does not, and they ask once a
// minute. A thread is marked read only on the person's own move — opened, pressed, written in —
// never by itself (speed.md). What is sent stands there at once, under an id of its own; not through, it goes on standing there until it
// is sent again or let go of, on another page and back too (unsent.ts) — in its own chat, as what is typed belongs to the chat it was typed in. Sent again though it had arrived, it
// is the one that is there (27 Dec 2026: an answer lost on the way made two of it, and told whom it named twice).

export function useTalk({ list: first, talk, canSpeak, openWith, seen = false }: {
  list: ChatList
  talk: ChatThread | null
  canSpeak: boolean
  openWith: string | null
  /** Viewed as somebody: the list stays as the page made it — read again, it would be the list of the login that looks. */
  seen?: boolean
}) {
  const [list, setList] = useState(first)
  const { me } = first
  const [to, setTo] = useState(openWith && first.dms.some(d => d.staff === openWith) ? openWith : LOBBY)
  const [threads, setThreads] = useState<Record<string, ChatThread>>(talk ? { [LOBBY]: threadAgain(undefined, talk) } : {})
  const sending = useUnsent(me ?? '')
  const setSending = useCallback((change: (l: readonly Sending[]) => readonly Sending[]) => setUnsent(me ?? '', change), [me])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const marked = useRef<Record<string, number>>({})
  /** Those of one's own that were read in the thread. */
  const came = useRef(new Set<string>())
  const thread = threads[to]

  const mark = useCallback((w: string, t: ChatThread | undefined) => {
    const last = t?.messages.at(-1)
    if (!last || !me || !canSpeak) return
    setList(l => w === LOBBY ? { ...l, lobby: { ...l.lobby, unread: false } } : { ...l, dms: l.dms.map(d => (d.staff === w ? { ...d, unread: false } : d)) })
    const was = marked.current[w] ?? 0
    if (last.id <= was) return
    marked.current[w] = last.id
    if (last.from === me) return
    // One's name in it was read with it: the bell has one line less.
    const called = !!t?.messages.some(m => m.id > was && m.names?.includes(me))
    void readMktChat(w, last.id).then(r => { if (r.ok && called) countAgain() }, () => undefined)
  }, [me, canSpeak])
  /** There by now, whatever became of its answer. */
  const arrived = useCallback((t: ChatThread) => {
    for (const m of t.messages) if (m.once) came.current.add(m.once)
    setSending(l => (l.some(x => came.current.has(x.key)) ? l.filter(x => !came.current.has(x.key)) : l))
  }, [setSending])
  const load = useCallback(async (w: string, opened = false) => {
    const t = await readChatThread(w)
    if (!t) return false
    setThreads(all => ({ ...all, [w]: threadAgain(all[w], t) }))
    arrived(t)
    // The list of the chats says so too, without being asked for.
    const last = t.messages.at(-1)
    const news = (d: { last: ChatMessage | null; unread: boolean }) =>
      !last || last.id === d.last?.id ? {} : { last, unread: !!me && last.from !== me && last.id > (marked.current[w] ?? 0) }
    setList(l => w === LOBBY ? { ...l, lobby: { ...l.lobby, ...news(l.lobby) } } : { ...l, dms: l.dms.map(d => (d.staff === w ? { ...d, ...news(d) } : d)) })
    if (opened) mark(w, t)
    return true
  }, [mark, me, arrived])
  const open = useCallback((w: string) => {
    setTo(w)
    void load(w, true)
  }, [load])

  // The thread it opens on, unless the page brought it — one opened by hand is read as it is opened; then as somebody writes in it.
  // What is written in another one, and what nobody knows whose it is, the list says.
  const { touch } = usePulse(async said => {
    const whose = new Set(said.map(x => x.of ?? ''))
    const any = !whose.size || whose.has('')
    const both = await Promise.all([
      any || whose.has(to) ? load(to) : true,
      !seen && (any || [...whose].some(w => w !== to)) ? readChatListNow().then(l => {
        if (l) setList(l)
        return !!l
      }) : true,
    ])
    return both.every(Boolean)
  }, { on: ['chat'], live: me ? 5 * MINUTE : MINUTE, deaf: me && !seen ? CHAT_POLL_MS : MINUTE })
  const begun = useRef(false)
  useEffect(() => {
    if (begun.current) return
    begun.current = true
    touch()
    if (talk) arrived(talk)
    if (!thread) void load(to)
  }, [thread, load, to, touch, talk, arrived])

  const add = useCallback((m: ChatMessage, w = LOBBY) => {
    marked.current[w] = Math.max(marked.current[w] ?? 0, m.id)
    setThreads(all => {
      const t = all[w] ?? { with: w, messages: [], more: false, upTo: 0 }
      return t.messages.some(x => x.id === m.id) ? all : { ...all, [w]: { ...t, messages: [...t.messages, m].sort((a, b) => a.id - b.id) } }
    })
    setList(l => w === LOBBY ? { ...l, lobby: { last: m, unread: false } } : { ...l, dms: l.dms.map(d => (d.staff === w ? { ...d, last: m, unread: false } : d)) })
  }, [])
  const typed = drafts[to] ?? ''
  const type = useCallback((text: string) => setDrafts(d => ({ ...d, [to]: text })), [to])
  /** Off it goes; not through, it is held. */
  const post = useCallback(async (one: Sending) => {
    setSending(l => [...l.filter(x => x.key !== one.key), { ...one, held: false }])
    const r = await sendMktChat(one.to, one.body, [...one.names], one.key).catch(() => ({ ok: false as const, reason: 'Your message could not be sent. Please try again.' }))
    if (r.ok) {
      add(r.message, one.to)
      return setSending(l => l.filter(x => x.key !== one.key))
    }
    if (came.current.has(one.key)) return
    flash(r.reason)
    setSending(l => l.map(x => (x.key === one.key ? { ...x, held: true } : x)))
  }, [add, setSending])
  /** What is typed in the chat that is open, and whom it names. */
  const send = useCallback(async (names: string[] = []) => {
    const body = tidyMessage(toSend(typed))
    if (!body || !canSpeak) return
    // Cut short, what stands at its end would be none any more.
    if (toSend(typed).trim().length > CHAT_MAX) return flash('That is too much for one message. Send it in two.')
    type('')
    await post({ key: crypto.randomUUID(), to, body, typed: tidyMessage(typed) ?? '', names, held: false })
  }, [to, typed, type, canSpeak, post])
  /** One that is held is let go of. */
  const letGo = useCallback((key: string) => setSending(l => l.filter(x => x.key !== key)), [setSending])
  const earlier = useCallback(async () => {
    const at = thread?.messages[0]
    const older = at ? await readChatThread(to, at.id) : null
    // Read again meanwhile and begun somewhere else: these do not join it.
    if (older) setThreads(all => (all[to]?.messages[0]?.id === at?.id ? { ...all, [to]: { ...all[to], more: older.more, messages: [...older.messages, ...all[to].messages] } } : all))
  }, [thread, to])

  return {
    list, me, to, thread, sending: sending.filter(x => x.to === to), canSpeak: canSpeak && !!me, peer: list.dms.find(d => d.staff === to) ?? null,
    unread: list.lobby.unread || list.dms.some(d => d.unread), open, mark: () => mark(to, thread), add, typed, type, send, again: post, letGo, earlier,
  }
}
export type Talk = ReturnType<typeof useTalk>
