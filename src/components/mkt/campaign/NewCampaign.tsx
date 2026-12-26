'use client'

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createMktCampaign } from '@/lib/marketing/campaign-actions'
import { offersKept, tidy, type CampFields } from '@/lib/marketing/campaign-edit'
import { CAMP_MAX_FILES, campHref, type CampDoc, type CampKit } from '@/lib/marketing/campaigns'
import { officeToday } from '@/lib/office-time'
import CoMark from '../frame/CoMark'
import FormWindow from '../frame/FormWindow'
import f from '../frame/frame.module.css'
import w from '../frame/form.module.css'
import { Icon } from '../frame/icons'
import { useSay } from '../frame/Say'
import { markFresh } from '../work/fresh'
import CampForm from './CampForm'
import { forgetKit, useKit } from './kit'
import type { Put } from './Offers'
import { closeNewCampaign, leaveNewCampaign, useNewCampaign, type NewCampPreset } from './open-new'
import { freshOf, freshShot, letGo, sendShot, takeBack, type Fresh } from './photo'
import Shots from './Shots'
import { useFiles } from './useFiles'
import { UNSAVED } from './useCampaign'
import s from './campaign.module.css'

// New Campaign (note 10, picture 10a): the campaign's own page as a window — its name, whose it is, then the same parts —, made
// with one button. What is typed stays until it is made, also when the window closes in between. Its photos are sent as it is
// made: nothing lies in the bucket that no campaign names.

interface Draft { sub: string | null; fields: CampFields; files: Fresh[] }
const blank = (): Draft => ({ sub: null, fields: { name: '', theme: '', kind: 'promotion', products: [], offers: [], from: '', until: '' }, files: [] })
/** What was typed, kept while the view is open. */
let kept: Draft | null = null

/** Stands in the shell: the window, while somebody asked for it. */
export default function NewCampaign() {
  const preset = useNewCampaign()
  const kit = useKit(!!preset)
  const { say, said } = useSay()
  return (
    <>
      {preset ? <Window key={JSON.stringify([preset.sub, preset.from, preset.until, preset.task, preset.minutes])} preset={preset} kit={kit} say={say} /> : null}
      {said}
    </>
  )
}

/** What it opens with: what was typed before, under what it was opened for. */
function start(p: NewCampPreset): Draft {
  const was = kept ?? blank()
  const until = p.until && p.from && p.until >= p.from ? p.until : ''
  return { ...was, fields: { ...was.fields, ...(p.from && until ? { from: p.from, until } : {}) } }
}

function Window({ preset, kit, say }: { preset: NewCampPreset; kit: CampKit; say: (words: string) => void }) {
  const router = useRouter()
  const pathname = usePathname()
  const [draft, setDraft] = useState(() => start(preset))
  const live = useRef(draft)
  const [half, setHalf] = useState(!!preset.from && !preset.until)
  const [busy, setBusy] = useState('')
  const set = (next: Draft) => {
    live.current = next
    kept = next
    setDraft(next)
  }
  const put: Put = change => {
    const fields = { ...live.current.fields, ...change(live.current.fields) }
    set({ ...live.current, fields })
    return fields
  }
  const { sub } = draft
  /** Another company: its products are other ones; names typed go along. */
  const choose = (id: string) => {
    const { sub: was, fields } = live.current
    if (id !== was) set({ ...live.current, sub: id, fields: was ? { ...fields, products: fields.products.filter(p => !p.id) } : fields })
  }
  // Opened for a company: it is chosen once the companies are read.
  const asked = useRef(preset.sub)
  useEffect(() => {
    const key = asked.current
    if (!key || !kit.subs.length) return
    asked.current = undefined
    const co = kit.subs.find(x => x.id === key || x.code === key.toUpperCase())
    if (co) choose(co.id)
  })
  const holidays = useMemo(() => new Map(kit.holidays.map(h => [h.day, h.name])), [kit])
  const now = draft.fields
  const whole = !!tidy(now.name) && !!sub && !!now.from && !!now.until && !half

  const add = async (files: File[]) => {
    const room = CAMP_MAX_FILES - live.current.files.length
    if (files.length > room) say(`At most ${CAMP_MAX_FILES} photos and files`)
    const got = await freshOf(files.slice(0, Math.max(0, room)), say)
    set({ ...live.current, files: [...live.current.files, ...got] })
  }
  const cut = (key: string) => {
    const gone = live.current.files.filter(x => x.key === key)
    letGo(gone)
    void takeBack(gone.flatMap(x => (x.sent ? [x.sent] : [])))
    set({ ...live.current, files: live.current.files.filter(x => x.key !== key) })
  }
  const dropping = useFiles(busy ? null : files => void add(files))
  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [busy])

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
    const todo = live.current.files.filter(x => !x.sent)
    for (const [i, x] of todo.entries()) {
      setBusy(todo.length > 1 ? `Uploading ${i + 1} of ${todo.length}` : 'Uploading')
      const sent = await sendShot(x, say)
      if (!sent) return setBusy('')
      // Sent once: pressed again after a refusal, it is not sent again.
      set({ ...live.current, files: live.current.files.map(y => (y.key === x.key ? { ...y, sent } : y)) })
    }
    setBusy('Creating')
    const r = await createMktCampaign({
      sub, name: tidy(fields.name), theme: tidy(fields.theme), kind: fields.kind, products: fields.products, offers: offersKept(fields.offers), from: fields.from, until: fields.until,
      files: { add: live.current.files.flatMap(x => (x.sent ? [x.sent] : [])) }, task: preset.task, minutes: preset.minutes,
    }).catch(() => ({ ok: false as const, reason: UNSAVED }))
    setBusy('')
    if (!r.ok) return say(r.reason)
    letGo(live.current.files)
    kept = null
    if (fields.products.some(p => !p.id)) forgetKit()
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
          {kit.subs.map(c => (
            <button key={c.id} type="button" className={w.co} role="radio" aria-checked={sub === c.id} aria-label={c.name} title={c.name} disabled={!!busy} onClick={() => choose(c.id)}><CoMark co={c} /></button>
          ))}
        </div>
        <CampForm
          now={now} put={put} settle={() => undefined} can={!busy} kit={kit} holidays={holidays} today={kit.today || officeToday()} sub={sub} onSub={choose} most={5}
          start={preset.from && !preset.until ? preset.from : undefined} onHalf={setHalf}
          photos={<Shots shots={draft.files.map(x => freshShot(x, !!busy && !x.sent))} most={6} onAdd={busy ? undefined : files => void add(files)} onCut={busy ? undefined : cut} />}
        />
        <div className={w.foot}>
          <button type="submit" className={`${f.btn} ${f.dark}`} disabled={!whole || !!busy}>{busy || 'Create'}</button>
        </div>
      </form>
    </FormWindow>
  )
}
