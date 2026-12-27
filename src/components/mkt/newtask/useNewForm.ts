'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ideaBrief } from '@/lib/marketing/ideas'
import { blankForm, formOfDraft, heldCo, notFor, nothingLeft, sameForm, typedIn, withLinks, type DraftLine, type NewTaskSheet, type TaskForm } from '@/lib/marketing/new-task'
import type { TaskLinks } from '@/lib/marketing/new-task-links'
import { askedFrom, draftHere, dropKept, dropLeft, freshKept, keepNow, keepSoon, keptFor, madeKept, readDraft, readIdea, readSheet, setKept, sheetNow, unkept, type Kept, type Say } from './keep'

/** What stands in New Task's window: what it reads, what is typed in it, and the drafts one may go on with. */
export function useNewForm(who: string, links: TaskLinks, say: Say) {
  // One that nothing was typed in begins afresh; an idea, or a draft asked for, never takes the place of what was typed.
  const k = useRef<Kept>(undefined as unknown as Kept)
  if (!k.current) {
    const was = keptFor(who)
    const goesOn = !!was && typedIn(was.form) && !links.idea && !links.draft
    if (was && !goesOn && unkept(was)) void keepNow(was, say)
    k.current = goesOn ? was : freshKept(who)
  }
  const [form, setForm] = useState<TaskForm>(k.current.form)
  const [sheet, setSheet] = useState<NewTaskSheet | null>(null)
  const [drafts, setDrafts] = useState<DraftLine[]>([])
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  /** A pack's tasks are Billing's to begin again: no draft of one's own. */
  const loose = useRef(false)
  /** Its task is made: whatever is still taken back after that is taken back of nothing. */
  const over = useRef(false)

  /** Another one in its place. */
  const start = useCallback((next: Kept) => {
    k.current = next
    setKept(next)
    setForm(next.form)
  }, [])
  const put = useCallback((change: (f: TaskForm) => TaskForm) => {
    const next = change(k.current.form)
    if (next === k.current.form || over.current) return
    k.current.form = next
    setForm(next)
    if (loose.current) return
    setKept(k.current)
    keepSoon(k.current, say)
  }, [say])

  const rest = useRef<TaskLinks>({ ...links })
  useEffect(() => {
    let on = true
    /** What it was opened with, put in as soon as it is known; each once, so that nothing picked since goes back. */
    const take = (s: NewTaskSheet) => {
      const todo = rest.current
      if (s.pack) {
        loose.current = true
        k.current = freshKept(who)
      }
      if (nothingLeft(todo, s)) say('Nothing of it is left to start')
      // What it is opened with is nobody's typing: a draft that is only looked at stays as it was kept.
      const looked = sameForm(k.current.form, k.current.saved)
      const next = withLinks(k.current.form, todo, s)
      rest.current = {
        ...(todo.sub && !s.subs.some(x => x.code === todo.sub!.toUpperCase()) ? { sub: todo.sub } : {}),
        ...(todo.flow && !s.flows.some(x => x.id === todo.flow) ? { flow: todo.flow } : {}),
      }
      k.current.form = next
      if (looked) k.current.saved = next
      setForm(next)
      setSheet(s)
      setDrafts(s.drafts)
    }
    const open = async () => {
      const here = keptFor(who) ? null : draftHere(who)
      const draft = links.draft ?? (links.idea || typedIn(k.current.form) ? null : here)
      const seen = sheetNow(who, links)
      const again = readSheet(who, links)
      const [first, kept, idea] = await Promise.all([seen ?? again, draft ? readDraft(draft) : null, links.idea ? readIdea(links.idea) : null])
      if (!on) return
      if (!first) return setFailed(true)
      setFailed(false)
      // Typed in meanwhile, it stands: the draft stays on the list.
      if (kept && !typedIn(k.current.form)) start(freshKept(who, formOfDraft(kept.data, first), kept))
      if (idea && !typedIn(k.current.form)) start(freshKept(who, { ...blankForm(), name: idea.title.slice(0, 140), brief: ideaBrief(idea), sub: first.subs.some(x => x.id === idea.sub) ? idea.sub ?? '' : '' }))
      take(first)
      if (!seen) return
      const now = await again
      if (on && now) take(now)
    }
    void open()
    return () => { on = false }
    // Read once as it opens, and again when asked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tries])

  // A draft's campaign may be of a company nothing new is offered for: read with it, that company is there. Not there even so, it
  // is made for none of that any more, and that is said.
  const whose = heldCo(form)
  const { campaign, sold } = form.to
  useEffect(() => {
    if (!sheet || !whose || sheet.subs.some(s => s.id === whose)) return
    let on = true
    void readSheet(who, { ...(campaign ? { campaign: campaign.id } : {}), ...(sold ? { sold: sold.id } : {}) }).then(s => {
      if (!on) return
      if (!s) return setFailed(true)
      if (s.subs.some(x => x.id === whose)) return setSheet({ ...sheet, subs: s.subs })
      put(f => ({ ...notFor(notFor(f, 'campaign'), 'sold'), sub: f.sub === whose ? '' : f.sub }))
      say(`${campaign?.name || 'What was sold'} is not there any more`)
    })
    return () => { on = false }
  }, [sheet, whose, campaign, sold, who, put, say])

  // Leaving with something typed that is not kept yet is asked about.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (!loose.current && unkept(k.current)) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [])
  // The window closed: kept now.
  useEffect(() => () => { if (!loose.current && !sameForm(k.current.form, k.current.saved) && (unkept(k.current) || k.current.draft.id)) void keepNow(k.current, say) }, [say])

  /** One of the drafts, in the place of this one — which is kept first. */
  const openDraft = useCallback(async (id: string) => {
    const was = k.current
    if (!sheet) return
    if (unkept(was) && !(await keepNow(was, say))) return
    const draft = await readDraft(id)
    if (!draft) return say('That draft is not there any more')
    if (was.draft.id) setDrafts(l => [{ id: was.draft.id as string, title: was.form.name.trim(), sub: was.form.sub, at: new Date().toISOString() }, ...l.filter(d => d.id !== was.draft.id)])
    start(freshKept(who, formOfDraft(draft.data, sheet), draft))
  }, [say, sheet, start, who])
  /** Everything typed goes; taken back, it is kept again. */
  const startOver = useCallback(() => {
    const was = k.current
    const back = was.form
    dropKept(was)
    setDrafts(l => l.filter(d => d.id !== was.draft.id))
    start(freshKept(who))
    say('Started over', () => { start(freshKept(who, back)); keepSoon(k.current, say) })
  }, [say, start, who])

  return {
    form, put, sheet, failed, again: () => setTries(n => n + 1),
    /** The drafts of one's own but the one open. */
    drafts: drafts.filter(d => d.id !== k.current.draft.id), openDraft, startOver,
    /** The draft it is typed in, once everything typed is kept. */
    keep: useCallback(async () => (loose.current ? null : (await keepNow(k.current, say)) ? k.current.draft.id : null), [say]),
    /** What a task of it is made from: one of a pack's by its own key, else the draft it is typed in. */
    fromOf: useCallback((key: string, draft: string | null) => askedFrom(k.current, loose.current ? key : '', draft), []),
    /** Made. `left`: a draft of the same words that did not go with it. */
    made: useCallback((left: string | null) => {
      over.current = true
      if (loose.current) return
      if (left) dropLeft(left)
      madeKept(k.current)
      k.current = freshKept(who)
    }, [who]),
  }
}
