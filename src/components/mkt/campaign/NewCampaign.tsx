'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createMktCampaign } from '@/lib/marketing/campaign-actions'
import { offersKept, tidy } from '@/lib/marketing/campaign-edit'
import { forCompany } from '@/lib/marketing/campaign-goods'
import { leftBehind, type LibFile } from '@/lib/marketing/library'
import { CAMP_MAX_FILES, campHref, shelfOf, type CampDoc, type CampKit } from '@/lib/marketing/campaigns'
import { officeToday } from '@/lib/office-time'
import { CoNamed } from '../frame/CoMark'
import FormWindow from '../frame/FormWindow'
import f from '../frame/frame.module.css'
import w from '../frame/form.module.css'
import { Icon } from '../frame/icons'
import { UNSAVED, useSay } from '../frame/Say'
import { markFresh } from '../work/fresh'
import CampForm from './CampForm'
import { blank, holdsDraft, keepDraft, keptDraft, type Draft } from './draft'
import { useKit } from './kit'
import type { Put } from './Offers'
import { closeNewCampaign, leaveNewCampaign, useNewCampaign, type NewCampPreset } from './open-new'
import { freshOf, freshShot, isKept, keptOf, letGo, sendShot, takeBack, type Fresh, type Sent } from './photo'
import Shots from './Shots'
import { useFiles } from './useFiles'
import s from './campaign.module.css'

// New Campaign (note 10, picture 10a): the campaign's own page as a window — its name, whose it is, then the same parts —, made
// with one button. What is typed stays until it is made, also when the window closes or the page is loaded again in between
// (draft.ts). Its photos are sent as it is made: nothing lies in the bucket that no campaign names.

/** Stands in the shell: the window, while somebody asked for it. `who`: the login. */
export default function NewCampaign({ who }: { who: string }) {
  const preset = useNewCampaign()
  const { say, said } = useSay()
  const kit = useKit(preset, () => say('The companies could not be read. Please open it again.'))
  const open = useRef(false)
  useEffect(() => { open.current = !!preset }, [preset])
  useEffect(() => {
    const ask = (e: Event) => { if (holdsDraft(who, e, open.current)) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [who])
  return (
    <>
      {preset ? <Window key={JSON.stringify([preset.sub, preset.from, preset.until, preset.task, preset.minutes])} who={who} preset={preset} kit={kit} say={say} /> : null}
      {said}
    </>
  )
}

/** What it opens with: what was typed before, under what it was opened for. */
function start(who: string, p: NewCampPreset): Draft {
  const was = keptDraft(who) ?? blank()
  const until = p.until && p.from && p.until >= p.from ? p.until : ''
  return { ...was, fields: { ...was.fields, ...(p.from && until ? { from: p.from, until } : {}) } }
}

function Window({ who, preset, kit, say }: { who: string; preset: NewCampPreset; kit: CampKit; say: ReturnType<typeof useSay>['say'] }) {
  const router = useRouter()
  const pathname = usePathname()
  const [draft, setDraft] = useState(() => start(who, preset))
  const live = useRef(draft)
  const [half, setHalf] = useState(!!preset.from && !preset.until)
  const [busy, setBusy] = useState('')
  const set = (next: Draft) => {
    live.current = next
    keepDraft(who, next)
    setDraft(next)
  }
  const put: Put = change => {
    const fields = { ...live.current.fields, ...change(live.current.fields) }
    set({ ...live.current, fields })
    return fields
  }
  const { sub } = draft
  /** Its products are that company's: those it has none of by that name go, which is said, names typed go along. */
  const asked = useRef(preset.sub)
  const choose = (id: string) => {
    asked.current = undefined
    const { sub: was, fields } = live.current
    if (id === was) return
    const { products, gone } = forCompany(fields.products, shelfOf(kit, id))
    set({ ...live.current, sub: id, fields: { ...fields, products } })
    if (!gone.length) return
    say(`${gone[0].name}${gone.length > 1 ? ` and ${gone.length - 1} more are not` : ' is not one of'} ${of(id)?.name ?? ''}’s`, () => {
      // Made meanwhile: nothing of it comes back as a draft.
      if (keptDraft(who)?.id !== live.current.id) return
      const now = live.current.fields
      // What was put on since stays, but for what is the other company's.
      set({ ...live.current, sub: was, fields: { ...now, products: [...fields.products, ...now.products.filter(p => !p.id && !products.includes(p))] } })
    })
  }
  const of = (key: string) => [...kit.subs, ...kit.known].find(x => x.id === key || x.code === key.toUpperCase())
  // Opened for a company: it is chosen once the companies are read.
  useEffect(() => {
    const key = asked.current
    if (!key) return
    const co = of(key)
    if (co && (preset.task || kit.subs.some(x => x.id === co.id))) choose(co.id)
  })
  // Made for a task, it is that task's company's, offered for other new things or not, and no other is to pick.
  const held = preset.task && preset.sub ? of(preset.sub) : undefined
  const cos = preset.task && preset.sub ? (held ? [held] : []) : kit.subs
  const holidays = useMemo(() => new Map(kit.holidays.map(h => [h.day, h.name])), [kit])
  const now = draft.fields
  const whole = !!tidy(now.name) && !!sub && (!kit.subs.length || cos.some(c => c.id === sub)) && !!now.from && !!now.until && !half

  const add = async (files: File[]) => {
    const room = CAMP_MAX_FILES - live.current.files.length
    if (files.length > room) say(`At most ${CAMP_MAX_FILES} photos and files`)
    const got = await freshOf(files.slice(0, Math.max(0, room)), say)
    set({ ...live.current, files: [...live.current.files, ...got] })
  }
  /** The Library's: they stay there, and are named as it is made. */
  const pick = (more: LibFile[], off: string[], late: string[]) => {
    if (late.length) say(leftBehind(late, 'campaign'))
    const left = live.current.files.filter(x => !isKept(x) || !off.includes(x.lib.id))
    const room = CAMP_MAX_FILES - left.length
    if (more.length > room) say(`At most ${CAMP_MAX_FILES} photos and files`)
    set({ ...live.current, files: [...left, ...more.slice(0, Math.max(0, room)).map(keptOf)] })
  }
  const cut = (key: string) => {
    const gone = live.current.files.filter(x => x.key === key)
    letGo(gone)
    void takeBack(gone.flatMap(x => (!isKept(x) && x.sent ? [x.sent] : [])))
    set({ ...live.current, files: live.current.files.filter(x => x.key !== key) })
  }
  // While it is made it takes no more, and what is pasted then is not the page's under it either.
  const dropping = useFiles(files => { if (!busy) void add(files) }) && !busy

  // Another page from the menu, or the way back: it goes with the page it was opened over — not while it is being made; it is
  // made then, and moves nobody from where they are.
  const over = useRef(pathname)
  const away = useRef(false)
  useEffect(() => {
    if (over.current === pathname) return
    over.current = pathname
    if (busy) away.current = true
    else leaveNewCampaign()
  }, [pathname, busy])
  const shut = () => (away.current ? leaveNewCampaign() : closeNewCampaign())
  const close = () => { if (!busy) shut() }
  const make = async (e: FormEvent) => {
    e.preventDefault()
    if (!whole || !sub || busy) return
    const { fields } = live.current
    const todo = live.current.files.filter((x): x is Fresh => !isKept(x) && !x.sent)
    for (const [i, x] of todo.entries()) {
      setBusy(todo.length > 1 ? `Uploading ${i + 1} of ${todo.length}` : 'Uploading')
      const sent = await sendShot(x, say)
      if (!sent) return setBusy('')
      // Sent once: pressed again after a refusal, it is not sent again.
      set({ ...live.current, files: live.current.files.map(y => (y.key === x.key ? { ...y, sent } : y)) })
    }
    setBusy('Creating')
    const r = await createMktCampaign({
      id: live.current.id, sub, name: tidy(fields.name), theme: tidy(fields.theme), kind: fields.kind, products: fields.products, offers: offersKept(fields.offers), from: fields.from, until: fields.until,
      files: { add: live.current.files.flatMap((x): (Sent | { lib: string })[] => (isKept(x) ? [{ lib: x.lib.id }] : x.sent ? [x.sent] : [])) }, task: preset.task, minutes: preset.minutes,
    }).catch(() => ({ ok: false as const, reason: UNSAVED }))
    setBusy('')
    if (!r.ok) return say(r.reason)
    letGo(live.current.files)
    keepDraft(who, null)
    done(r.doc)
  }
  const done = (doc: CampDoc) => {
    shut()
    if (preset.onMade) return preset.onMade(doc)
    // The Work List shows it where it stands; from anywhere else its own page opens, but where it was made for a task.
    if (pathname === '/marketing/projects' || pathname === '/marketing/campaigns/new') markFresh(doc.id)
    else if (!preset.task && !preset.minutes && !away.current) router.push(campHref(doc.code))
    say(`${doc.code} · ${doc.name}`)
  }
  return (
    <FormWindow label="New Campaign" className={`${s.window}${dropping ? ` ${s.dropping}` : ''}`} onClose={close}>
      <form onSubmit={e => void make(e)}>
        <div className={w.head}>
          <input
            data-first="" className={w.name} placeholder="Campaign name" aria-label="Campaign name" maxLength={80} readOnly={!!busy} value={now.name}
            onChange={e => { const v = e.target.value; put(() => ({ name: v }), true) }} onKeyDown={e => { if (e.key === 'Enter' && !whole) e.preventDefault() }}
          />
          <button type="button" className={f.round} title="Close" aria-label="Close" onClick={close}><Icon name="x" /></button>
        </div>
        <div className={w.cos} role="radiogroup" aria-label="Company">
          {kit.subs.length && !cos.length ? <span className={s.shut}>No campaign can be made for this task’s company</span> : null}
          {cos.map(c => (
            <button key={c.id} type="button" className={w.co} role="radio" aria-checked={sub === c.id} aria-label={c.name} title={c.name} disabled={!!busy} onClick={() => choose(c.id)}><CoNamed co={c} under /></button>
          ))}
        </div>
        <CampForm
          now={now} put={put} settle={() => undefined} can={!busy} kit={kit} holidays={holidays} today={kit.today || officeToday()} sub={sub} onSub={choose} most={5}
          start={preset.from && !preset.until ? preset.from : undefined} onHalf={setHalf}
          photos={
            <Shots
              shots={draft.files.map(x => freshShot(x, !!busy && !isKept(x) && !x.sent))} most={6} onAdd={busy ? undefined : files => void add(files)} onCut={busy ? undefined : cut}
              library={{ co: sub, taken: draft.files.flatMap(x => (isKept(x) ? x.lib.id : [])), onPick: pick }}
            />
          }
        />
        <div className={w.foot}>
          <button type="submit" className={`${f.btn} ${f.dark}`} disabled={!whole || !!busy}>{busy || 'Create'}</button>
        </div>
      </form>
    </FormWindow>
  )
}
