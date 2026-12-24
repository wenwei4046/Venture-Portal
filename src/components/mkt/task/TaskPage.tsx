'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { decideMktStage, deleteMktProject, nudgeMkt, putMktFree, saveMktStageFiles, saveMktWork, setMktSeries, submitMktStage } from '@/lib/marketing/actions'
import {
  nameOf, newFromHref, opensFrom, picWaits, TASK_COL_TYPES, seriesView, subsOutText, taskView, trailLines, type FreeBlock, type FreeType, type MktTaskPage, type TaskViewer, type Tone,
} from '@/lib/marketing/task'
import { flowFromPage, rowsToCells, rowsToValue } from '@/lib/marketing/task-flow-page'
import { addMktStageOption, addMktTaskColumn, reassignMktApprover, reassignMktStage, removeMktTaskColumn, saveMktTable, setMktTaskNotify } from '@/lib/marketing/task-actions'
import type { FlowField, FlowRow, FlowValue } from '@/lib/marketing/task-flow-view'
import { fileRoute } from '@/lib/storage/browser'
import { fieldKey, missingWork, type FormField, type PickPerson, type StageFile, type StageWork, type WorkLink } from '@/lib/marketing/tasks'
import { LIB_MAX_BYTES, STAGE_MAX_FILES, stagePath, type TaskFile } from '@/lib/marketing/library'
import { sameAnswer, type OptionLists } from '@/lib/marketing/options'
import type { AdsPage } from '@/lib/marketing/ads'
import { createClient } from '@/lib/supabase/client'
import AdsReport from '../ads/AdsReport'
import ProjectSheet from '../audit/ProjectSheet'
import a from '../audit/audit.module.css'
import { ownTask } from '@/lib/marketing/projects'
import ChoiceField from './ChoiceField'
import NotifyDone from './NotifyDone'
import nd from './notify-done.module.css'
import StageFiles from './StageFiles'
import TaskContents from './TaskContents'
import TaskLibrary from './TaskLibrary'
import TaskMinutes from './TaskMinutes'
import TaskPicLink from './TaskPicLink'
import TaskPosts from './TaskPosts'
import type { TaskContent } from '@/lib/marketing/contents'
import TaskFlow from './TaskFlow'
import TaskSubtasks from './TaskSubtasks'
import s from './task.module.css'

// A task's page (`New Task Page.dc.html`): where it stands and who it is with, what the viewer may do now — Accept,
// work their stage (its fields, notes, links and files — uploaded, ②b-2e) and Submit for approval / Complete it, or as its approver Approve /
// Request changes — the stages in a rail, the stage's subtasks (✂️ Split, a delivery, Review delivery — TaskSubtasks),
// each stage's work, the Free space anybody on the task writes in, a recurring task's runs, and the trail. Every answer
// comes back with the task as it now stands.

const TONE: Record<Tone, string> = { red: s.red, waiting: s.waiting, done: s.done, draft: s.draft }
const INPUT_TYPES = new Set(['Text', 'Number', 'Date', 'Person'])
const blockId = () => (Math.random().toString(36).slice(2) + '00000000').slice(0, 10)
const isLink = (v: string) => /^https?:\/\/\S+$/i.test(v.trim())
/** A flow field's id back to its stage and label (task-flow-page's fieldId). */
const splitFieldId = (id: string): [number, string] => {
  const k = id.indexOf(':')
  return [Number(id.slice(0, k)), id.slice(k + 1)]
}

export default function TaskPage({ initial, can, files = [], splitPeople = [], lists: initialLists = {}, ads = null, contents = [], loads }: {
  initial: MktTaskPage
  can: TaskViewer
  files?: TaskFile[]
  /** Whom ✂️ Split into subtasks offers — read only for the owner of a stage that splits. */
  splitPeople?: PickPerson[]
  /** The shared option lists (③d-2) a choice may offer — an option added on the spot joins its list here too. */
  lists?: OptionLists
  /** Its Ads report (2026-10-25) — a quick task's or a series' (never a run's). */
  ads?: AdsPage | null
  /** The contents made for it (the Content Tracker's). */
  contents?: TaskContent[]
  /** Each person's open tasks now — read for a manager, for the reassign modal's "{n} active". */
  loads?: Record<string, number>
}) {
  const router = useRouter()
  const [page, setPage] = useState(initial)
  const [lists, setLists] = useState<OptionLists>(initialLists)
  const [pending, start] = useTransition()
  const [toast, setToast] = useState<string | null>(null)
  const [modal, setModal] = useState(false)
  const [sheet, setSheet] = useState<'map' | 'audit' | null>(null)
  const [reason, setReason] = useState('')
  const [askDelete, setAskDelete] = useState(false)
  const [linkDraft, setLinkDraft] = useState('')
  const [sending, setSending] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
  }, [])
  const say = (t: string) => {
    setToast(t)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }

  const p = page.project
  const view = taskView(page, can)
  const mine = view.mine

  // The viewer's own stage, worked here: a copy of its work, saved field by field (only what changed).
  const mineKey = mine ? `${p.id}:${mine.idx}:${mine.status}:${mine.ver}` : ''
  const [workFor, setWorkFor] = useState(mineKey)
  const [work, setWork] = useState<StageWork | null>(mine?.work ?? null)
  const saved = useRef<StageWork | null>(mine?.work ?? null)
  if (workFor !== mineKey) {
    setWorkFor(mineKey)
    setWork(mine?.work ?? null)
    saved.current = mine?.work ?? null
  }
  const missing = mine && work ? missingWork(mine.form, work) : view.missing
  /** Why the viewer's stage is not handed on yet: its fields first, then its subtasks. */
  const holdNote = missing.length ? `Fill in ${missing.join(', ')}` : view.subsOut ? subsOutText(view.subsOut) : ''

  // The Free space: block by block.
  const [freeFor, setFreeFor] = useState(p.id)
  const [free, setFree] = useState<FreeBlock[]>(p.free)
  if (freeFor !== p.id) {
    setFreeFor(p.id)
    setFree(p.free)
  }
  const me = page.me
  const onTask = !!me && (p.owner === me || page.stages.some(x => x.owner === me || x.appr.some(a => a.kind === 'person' && a.staff === me)) || page.subtasks.some(t => t.assignee === me))
  const canFree = (can.manage || (can.edit && onTask)) && p.status !== 'cancelled'

  const fresh = (next: MktTaskPage | null) => {
    if (next) setPage(next)
    else router.refresh()
  }

  // The last approval passed (or the last stage, with none, was submitted): the celebration plays.
  const [celebrate, setCelebrate] = useState<number | null>(null)
  const cheer = (next: MktTaskPage | null) => {
    if (next?.project.status === 'done' && page.project.status !== 'done') setCelebrate(Date.now())
  }

  const submit = (pick: string | null = null) =>
    start(async () => {
      if (!mine) return
      const next = page.stages[mine.idx + 1]
      const approver = mine.appr[0]
      const r = await submitMktStage(p.id, pick)
      if (!r.ok) return say(r.reason)
      cheer(r.page)
      fresh(r.page)
      if (approver) say(`Submitted · sent to ${approver.kind === 'pic' ? 'the PIC' : nameOf(page.team, approver.staff)}`)
      else say(next ? `Done · ${next.name} opens for ${nameOf(page.team, next.owner)}` : 'Task complete 🎉')
    })

  const decide = (approve: boolean) =>
    start(async () => {
      const cur = page.stages[p.cur]
      const r = await decideMktStage(p.id, approve, approve ? undefined : reason.trim())
      if (!r.ok) return say(r.reason)
      setModal(false)
      setReason('')
      cheer(r.page)
      fresh(r.page)
      if (!approve) return say('Sent back')
      const nextLevel = cur?.appr[cur.apprIdx + 1]
      const next = page.stages[p.cur + 1]
      say(nextLevel ? `Approved · on to ${nextLevel.kind === 'pic' ? 'the PIC' : nameOf(page.team, nextLevel.staff)}` : next ? `Approved · ${next.name} opens next` : 'Approved · task done')
    })

  const series = (to: 'pause' | 'resume' | 'end') =>
    start(async () => {
      if (!page.series) return
      const r = await setMktSeries(page.series.id, to, p.id)
      if (!r.ok) return say(r.reason)
      fresh(r.page)
      say(to === 'pause' ? 'Paused · its runs wait' : to === 'resume' ? 'Resumed' : 'Ended · no more runs')
    })

  const save = async (patch: Parameters<typeof saveMktWork>[1], after: (w: StageWork) => StageWork) => {
    const r = await saveMktWork(p.id, patch)
    if (!r.ok) return say(r.reason)
    if (saved.current) saved.current = after(saved.current)
  }
  const saveVal = (f: FormField, value: string | boolean | string[]) => {
    if (!saved.current) return
    const before = saved.current.vals[f.label]
    // None picked of a Multi-select (③d-2) is no answer, as an emptied text.
    const empty = value === '' || value === false || (Array.isArray(value) && value.length === 0)
    if (sameAnswer(before, value) || (before === undefined && empty)) return
    void save({ vals: { [f.label]: empty && typeof value !== 'boolean' ? null : value } }, w => {
      const vals = { ...w.vals }
      if (empty && typeof value !== 'boolean') delete vals[f.label]
      else vals[f.label] = value
      return { ...w, vals }
    })
  }
  /** A choice answered (③d-2): kept on the form, then saved. */
  const answerChoice = (f: FormField, next: string | string[] | null) => {
    const value = next ?? (f.type === 'Multi-select' ? [] : '')
    setWork(cw => {
      if (!cw) return cw
      const vals = { ...cw.vals }
      if (next === null) delete vals[f.label]
      else vals[f.label] = next
      return { ...cw, vals }
    })
    saveVal(f, value)
  }
  /** An option added to a choice of this task (2026-12-20), then picked. */
  const ownOption = (idx: number, f: FormField) => async (option: string) => {
    const r = await addMktStageOption(p.id, idx, fieldKey(f), option)
    if (!r.ok) {
      say(r.reason)
      return null
    }
    fresh(r.page)
    return r.option
  }
  const saveNotes = () => {
    if (!work || !saved.current || work.notes === saved.current.notes) return
    const notes = work.notes
    void save({ notes }, w => ({ ...w, notes }))
  }
  const setLinks = (links: WorkLink[]) => {
    setWork(w => (w ? { ...w, links } : w))
    void save({ links }, w => ({ ...w, links }))
  }
  const addLink = () => {
    const url = linkDraft.trim()
    if (!work || !isLink(url)) return say('A link starts with https://')
    setLinks([...work.links, { url, label: '' }])
    setLinkDraft('')
  }

  // The stage's files: the whole list saved as it now stands — a refused save takes back what was just sent.
  const keepFiles = (list: StageFile[]) => list.map(f => ({ path: f.path, name: f.name, field: f.field }))
  const stageFilesSaved = (next: MktTaskPage | null) => {
    fresh(next)
    const now = next?.stages[next.project.cur]
    if (!now || now.idx !== mine?.idx) return
    setWork(w => (w ? { ...w, files: now.work.files } : w))
    if (saved.current) saved.current = { ...saved.current, files: now.work.files }
  }
  const sendFiles = (field: string | null, list: FileList) =>
    start(async () => {
      if (!saved.current) return
      const db = createClient() as unknown as SupabaseClient
      const room = STAGE_MAX_FILES - saved.current.files.length
      const picked = Array.from(list).filter(f => {
        if (f.size > LIB_MAX_BYTES) say(`${f.name} is over 2 GB — add it as a link.`)
        return f.size <= LIB_MAX_BYTES
      })
      if (picked.length > room) say('Twenty files at most on a stage.')
      const sent: { path: string; name: string; field: string | null }[] = []
      for (const [k, f] of picked.slice(0, Math.max(0, room)).entries()) {
        setSending(`Uploading ${k + 1} of ${Math.min(picked.length, room)} · ${f.name}`)
        const path = stagePath(f.name, crypto.randomUUID())
        const put = await db.storage.from('marketing').upload(path, f, { contentType: f.type || undefined })
        if (put.error) {
          say(put.error.message || `${f.name} could not be uploaded.`)
          continue
        }
        sent.push({ path, name: f.name, field })
      }
      setSending(null)
      if (!sent.length) return
      const r = await saveMktStageFiles(p.id, [...keepFiles(saved.current.files), ...sent])
      if (!r.ok) {
        await db.storage.from('marketing').remove(sent.map(x => x.path))
        return say(r.reason)
      }
      stageFilesSaved(r.page)
      say(sent.length === 1 ? `Uploaded ${sent[0].name}` : `${sent.length} files uploaded`)
    })
  const dropFile = (path: string) =>
    start(async () => {
      if (!saved.current) return
      const r = await saveMktStageFiles(p.id, keepFiles(saved.current.files.filter(f => f.path !== path)))
      if (!r.ok) return say(r.reason)
      stageFilesSaved(r.page)
    })

  const putBlock = async (b: FreeBlock, op: 'put' | 'remove' = 'put') => {
    const r = await putMktFree(p.id, op, { id: b.id, type: b.type, text: b.text, done: b.done })
    if (!r.ok) return say(r.reason)
    // The blocks as they stand (others' too), keeping what is being typed here.
    setFree(cur => r.free.map(x => {
      const here = cur.find(y => y.id === x.id)
      return here ? { ...x, text: here.text, done: here.done } : x
    }))
  }
  const addBlock = (type: FreeType) => {
    const b: FreeBlock = { id: blockId(), type, text: '', done: false, by: '' }
    setFree(cur => [...cur, b])
    void putBlock(b)
  }
  const editBlock = (id: string, patch: Partial<FreeBlock>) => setFree(cur => cur.map(x => (x.id === id ? { ...x, ...patch } : x)))

  const sv = seriesView(page)
  const lines = trailLines(page)
  const cur = page.stages[p.cur]
  const sendsBackTo = cur && cur.back != null && cur.back < cur.idx ? page.stages[cur.back] : null

  // ── The new top (Workflow Builder 2a — Task Flow.dc.html): the header, the banner, the strip, the focused stage. ──
  // A task whose stages run (or ran): not a series' pattern, not one still waiting for the PIC's minutes or its plan.
  const flowOn = !view.isSeries && !picWaits(p.picMinutes) && page.stages.length > 0 && (p.status === 'active' || p.status === 'done')
  // The viewer's own stage as typed here, over the page's.
  const shown: MktTaskPage = mine && work ? { ...page, stages: page.stages.map(x => (x.idx === mine.idx ? { ...x, work } : x)) } : page
  const flow = flowOn ? flowFromPage(shown, { loads }) : null
  // The clock: the page's day until the browser's own (so the server and the browser draw the same first), every 30 s.
  const [now, setNow] = useState(() => new Date(`${page.today || '2026-01-01'}T12:00:00+08:00`))
  useEffect(() => {
    setNow(new Date())
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])
  const formOf = (f: FlowField): FormField | undefined => (f.stage === null ? undefined : page.stages[f.stage]?.form.find(x => x.label === f.label))
  const onFlowValue = (f: FlowField, v: FlowValue, commit: boolean) => {
    const ff = formOf(f)
    if (!ff || !mine || f.stage !== mine.idx) return
    setWork(cw => (cw ? { ...cw, vals: { ...cw.vals, [ff.label]: v } } : cw))
    if (commit) saveVal(ff, v)
  }
  /** A table's rows: kept here as typed, saved whole once a change is done (a cell left, a row added or taken off). */
  const onFlowRows = (f: FlowField, rows: FlowRow[], commit: boolean) => {
    const ff = formOf(f)
    if (!ff || !mine || f.stage !== mine.idx) return
    const json = rowsToValue(f, rows)
    setWork(cw => (cw ? { ...cw, vals: { ...cw.vals, [ff.label]: json } } : cw))
    if (!commit) return
    void saveMktTable(p.id, ff.label, rowsToCells(f, rows)).then(r => {
      if (!r.ok) return say(r.reason)
      if (saved.current) saved.current = { ...saved.current, vals: { ...saved.current.vals, [ff.label]: json } }
    })
  }
  /** A write of the new top (⇄ Reassign, a column added or taken off): the task as it now stands, or the reason. */
  const taskWrite = (send: () => Promise<{ ok: true; page: MktTaskPage | null } | { ok: false; reason: string }>, done: string) =>
    start(async () => {
      const r = await send()
      if (!r.ok) return say(r.reason)
      fresh(r.page)
      say(done)
    })
  const nudge = () =>
    start(async () => {
      const r = await nudgeMkt(p.id)
      if (!r.ok) return say(r.reason)
      say(r.already ? `${r.who} was nudged within the hour` : `Nudged ${r.who}`)
    })
  /** A file's uploads and a choice's options, drawn by the page's own parts. */
  const renderField = (f: FlowField, editable: boolean) => {
    const ff = formOf(f)
    if (!ff || f.stage === null) return null
    const live = editable && mine?.idx === f.stage && !!work
    const ww = live && work ? work : page.stages[f.stage].work
    const v = ww.vals[ff.label]
    if (ff.type === 'Select' || ff.type === 'Multi-select') {
      return (
        <ChoiceField field={ff} value={v} lists={lists} live={live} busy={pending} say={say}
          onAnswer={next => live && answerChoice(ff, next)} onOwn={ownOption(f.stage, ff)}
          onList={(name, opts) => setLists(l => ({ ...l, [name]: opts }))} />
      )
    }
    if (ff.type === 'File') {
      return (
        <div className={s.fileField}>
          <StageFiles files={ww.files.filter(x => x.field === ff.label)} live={live} busy={pending} label={ff.label}
            onPick={list => sendFiles(ff.label, list)} onRemove={dropFile} />
          {!live && typeof v === 'string' && isLink(v) ? (
            <a className={s.fileChip} href={v} target="_blank" rel="noreferrer">📎 <span>{v}</span></a>
          ) : live ? (
            <input className={s.fInput} type="url" value={typeof v === 'string' ? v : ''} disabled={pending} placeholder="or a link — https://…" aria-label={ff.label}
              onChange={e => setWork(cw => (cw ? { ...cw, vals: { ...cw.vals, [ff.label]: e.target.value } } : cw))}
              onBlur={e => saveVal(ff, e.target.value.trim())} />
          ) : !ww.files.some(x => x.field === ff.label) ? <span className={s.noFiles}>Filled at {page.stages[f.stage].name}</span> : null}
        </div>
      )
    }
    return null
  }
  const crumbs = (
    <>
      <Link href="/marketing">← My Space</Link>
      {page.sub ? <><span>/</span><Link href={`/marketing/projects?sub=${encodeURIComponent(page.sub.code)}`}>{page.sub.name}</Link></> : null}
      {p.parentProject ? (
        <>
          <span>/</span>
          <Link href={`/marketing/projects/${encodeURIComponent(p.parentProject.trackId)}`}>📦 {p.parentProject.title}</Link>
        </>
      ) : null}
      {/* A project opened from this one (④-4c — answer 23): Marketing · Create's. */}
      {can.create && opensFrom(p) ? <><span>·</span><Link href={newFromHref(p.trackId)}>+ Open a project from here</Link></> : null}
    </>
  )
  const headExtra = (
    <>
      {p.source ? (
        <Link href={`/marketing/projects/${encodeURIComponent(p.source.trackId)}`} className={s.from} title={p.source.title}>
          ↳ Opened from <span className={s.fromTrack}>{p.source.trackId}</span>
        </Link>
      ) : null}
      {can.manage && p.kind === 'deliverable' && p.status === 'active' ? (
        <Link href={`/marketing/projects/${encodeURIComponent(p.trackId)}?plan=1`} className={s.from}>Assignment plan</Link>
      ) : null}
      {sending ? <span className={s.note} role="status">{sending}</span> : null}
      {mine && view.subsOut ? <span className={`${s.note} ${s.noteRed}`}>{subsOutText(view.subsOut)}</span> : null}
    </>
  )
  // Whoever opened it, or a manager: who is told once it is done, and Delete (2026-12-20).
  const owns = can.manage || ((can.create || can.edit) && ownTask(p, page.me))
  const running = p.status !== 'done' && p.status !== 'cancelled'
  const remove = () =>
    start(async () => {
      const r = await deleteMktProject(p.id)
      if (!r.ok) {
        setAskDelete(false)
        return say(r.reason)
      }
      router.replace('/marketing/projects')
    })
  const taskFoot = owns || p.notifyDone.length ? (
    <div className={nd.foot}>
      <NotifyDone value={p.notifyDone} people={page.team.map(t => ({ id: t.id, name: t.full || t.first }))} busy={pending}
        onChange={owns && running ? next => taskWrite(() => setMktTaskNotify(p.id, next), 'Saved') : undefined} />
      {owns ? (
        <span className={nd.del}>
          {askDelete ? (
            <>
              Delete this task?
              <button type="button" className={`${nd.btn} ${nd.red}`} disabled={pending} onClick={remove}>Delete</button>
              <button type="button" className={nd.btn} onClick={() => setAskDelete(false)}>Keep</button>
            </>
          ) : <button type="button" className={`${nd.btn} ${nd.red}`} disabled={pending} onClick={() => setAskDelete(true)}>Delete task</button>}
        </span>
      ) : null}
    </div>
  ) : null
  const requirementsBody = page.minutes ? (
    <TaskMinutes page={page} doc={page.minutes} can={can} source={view.requirements.source} onPage={fresh} say={say} />
  ) : (
    <div className={s.req}>
      <div className={s.reqSource}>{view.requirements.source}</div>
      <div className={s.reqText}>{view.requirements.text}</div>
    </div>
  )

  return (
    <div>
      {flow ? (
        <>
          <TaskFlow
            task={flow}
            me={page.me}
            isManager={can.manage}
            now={now}
            busy={pending}
            say={say}
            crumbs={crumbs}
            headExtra={headExtra}
            requirements={{
              peek: page.minutes ? `Meeting minutes · ${page.minutes.template.name}` : (p.brief || 'No extra details.').replace(/s+/g, ' '),
              body: requirementsBody,
              open: !!page.minutes && page.minutes.status !== 'completed',
            }}
            renderField={renderField}
            fileFilled={id => {
              const [i, label] = splitFieldId(id)
              const w = i === mine?.idx && work ? work : page.stages[i]?.work
              return !!w?.files.some(x => x.field === label)
            }}
            celebrate={celebrate}
            gif={flow.finish.gifPath ? fileRoute('marketing', flow.finish.gifPath) : null}
            onValue={onFlowValue}
            onRows={onFlowRows}
            onAddCol={(f, name, type) => {
              const ff = formOf(f)
              const t = TASK_COL_TYPES.find(x => x === type)
              if (ff && t) taskWrite(() => addMktTaskColumn(p.id, fieldKey(ff), name, t), `Column “${name}” added · only on this task`)
            }}
            onDropCol={(f, col) => {
              const ff = formOf(f)
              if (ff) taskWrite(() => removeMktTaskColumn(p.id, fieldKey(ff), col), 'Column taken off')
            }}
            onReassign={can.manage ? (i, staff, why) => taskWrite(() => reassignMktStage(p.id, i, staff, why || null), `${page.stages[i]?.name ?? 'Stage'} → ${nameOf(page.team, staff)} · told`) : undefined}
            onReassignApprover={can.manage ? (i, lv, from, staff, why) => taskWrite(() => reassignMktApprover(p.id, i, lv, from, staff, why || null), `${page.stages[i]?.name ?? 'Stage'} approval → ${nameOf(page.team, staff)} · told`) : undefined}
            onSubmit={pick => submit(pick)}
            onApprove={() => decide(true)}
            onChanges={() => setModal(true)}
            onNudge={can.manage ? nudge : undefined}
          />
          <div className={s.top}>
            {taskFoot}
            <TaskSubtasks part="list" page={page} can={can} people={splitPeople} onPage={fresh} say={say} />
          </div>
        </>
      ) : (
        <>
        <div className={s.top}>
          <div className={s.crumbs}>
            <Link href="/marketing/projects" className={s.crumbLink}>← Projects</Link>
            <span>/</span>
            {page.sub ? <Link href={`/marketing/projects?sub=${encodeURIComponent(page.sub.code)}`} className={s.crumbLink}>{page.sub.name}</Link> : null}
            <span>/</span>
            {p.parentProject ? (
              <>
                <Link href={`/marketing/projects/${encodeURIComponent(p.parentProject.trackId)}`} className={s.crumbLink}>📦 {p.parentProject.title}</Link>
                <span>/</span>
              </>
            ) : null}
            <span className={s.crumbText}>{p.title}</span>
            <span className={s.grow} />
            {/* A project opened from this one (④-4c — answer 23): Marketing · Create's; never from a series' pattern. */}
            {can.create && opensFrom(p) ? <Link href={newFromHref(p.trackId)} className={s.crumbLink}>+ Open a project from here</Link> : null}
            <span className={s.ver}>{view.version}</span>
          </div>
          <div className={s.headRow}>
            <div className={s.headLeft}>
              <div className={s.idRow}>
                <span className={s.track}>{p.trackId}</span>
                <span className={`${s.pill} ${TONE[view.tone]}`}><span className={s.pillDot} aria-hidden="true" />{view.status}</span>
                {p.source ? (
                  <Link href={`/marketing/projects/${encodeURIComponent(p.source.trackId)}`} className={s.from} title={p.source.title}>
                    ↳ Opened from <span className={s.fromTrack}>{p.source.trackId}</span>
                  </Link>
                ) : null}
              </div>
              <div className={s.title}>{p.title}</div>
            </div>
            <div className={s.headRight}>
              {/* A deliverable's Assignment Plan, the manager's (②b-2a). */}
              {can.manage && p.kind === 'deliverable' && (p.status === 'planning' || p.status === 'active') ? (
                <Link href={`/marketing/projects/${encodeURIComponent(p.trackId)}?plan=1`} className={`${s.btn}${p.status === 'planning' ? ` ${s.btnPrimary}` : ''}`}>
                  {p.status === 'planning' ? 'Plan it →' : 'Assignment plan'}
                </Link>
              ) : null}
              {view.actions.length ? (
                <div className={s.actions}>
                  {view.actions.map(a => {
                    const ready = a.key === 'submit' || a.key === 'complete' ? !holdNote : !a.disabled
                    return (
                      <button
                        key={a.key}
                        type="button"
                        disabled={pending || !ready}
                        className={`${s.btn}${a.key === 'changes' ? ` ${s.btnDanger}` : ` ${s.btnPrimary}`}`}
                        onClick={() => (a.key === 'changes' ? setModal(true) : a.key === 'approve' ? decide(true) : submit())}
                      >
                        {a.label}
                      </button>
                    )
                  })}
                </div>
              ) : null}
              {sending ? <span className={s.note} role="status">{sending}</span> : null}
              {mine ? (
                <span className={`${s.note}${holdNote ? ` ${s.noteRed}` : ''}`}>{holdNote || 'Ready'}</span>
              ) : view.note ? (
                <span className={`${s.note}${view.noteRed ? ` ${s.noteRed}` : ''}`}>{view.note}</span>
              ) : null}
            </div>
          </div>
          <div className={s.meta}>
            {view.meta.map(m => (
              <div key={m.k}>
                <div className={s.metaK}>{m.k}</div>
                <div className={s.metaV}>{m.v}</div>
              </div>
            ))}
          </div>
          {taskFoot}
          <div className={s.rail}>
            {view.rail.map((r, i) => (
              <div key={r.idx} className={s.railStage}>
                <div className={s.railTop}>
                  <div className={`${s.railMark}${r.state === 'done' ? ` ${s.railDone}` : r.state === 'current' ? ` ${s.railCur}` : ''}`}>{r.mark}</div>
                  {i < view.rail.length - 1 ? <div className={`${s.railLine}${r.state === 'done' ? ` ${s.railLineDone}` : ''}`} /> : null}
                </div>
                <div className={s.railText}>
                  <div className={`${s.railName}${r.state === 'current' ? ` ${s.railNameCur}` : ''}`}>{r.name}</div>
                  <div className={s.railWho}>{r.who}</div>
                  <div className={s.railAppr}>{r.appr} · due {r.due}</div>
                </div>
              </div>
            ))}
          </div>
          <TaskSubtasks part="list" page={page} can={can} people={splitPeople} onPage={fresh} say={say} />
        </div>
  
        {view.banner ? <div className={`${s.banner} ${TONE[view.banner.tone]}`}>{view.banner.text}</div> : null}
        </>
      )}

      <div className={s.body}>
        <div className={s.main}>
          {/* 🔗 Its stages the PIC approves on their link, its minutes not theirs (②a-5): the link to send them. */}
          {p.picLink ? <TaskPicLink page={page} pl={p.picLink} say={say} /> : null}
          {/* Written with meeting minutes (②a-3): the minutes are its requirements — signed, and written on by its owner. */}
          {flow ? null : page.minutes ? (
            <TaskMinutes page={page} doc={page.minutes} can={can} source={view.requirements.source} onPage={fresh} say={say} />
          ) : (
            <div>
              <div className={s.secHead}>
                <span className={s.secIcon} aria-hidden="true">📋</span>
                <span className={s.secTitle}>Requirements</span>
                <span className={s.tag}>🔒 Locked</span>
              </div>
              <div className={s.req}>
                <div className={s.reqSource}>{view.requirements.source}</div>
                <div className={s.reqText}>{view.requirements.text}</div>
              </div>
            </div>
          )}

          <TaskPosts page={page} can={can} onPage={fresh} say={say} />

          <TaskContents contents={contents} />

          {/* 📈 Its Ads report (2026-10-25 — the user's answer 57): the CRM's ads it reads, published to the PIC's link. */}
          {ads ? <AdsReport project={page.project.id} title={page.project.title} initial={ads} edit={can.edit} say={say} /> : null}

          <TaskSubtasks part="deliver" page={page} can={can} onPage={fresh} say={say} />

          {!view.isSeries ? (
            <TaskLibrary project={page.project.id} sub={page.project.sub} initial={files}
              open={page.project.status !== 'done' && page.project.status !== 'cancelled'} canEdit={can.edit} />
          ) : null}

          {sv ? (
            <div>
              <div className={s.secHead}>
                <span className={s.secIcon} aria-hidden="true">🔁</span>
                <span className={s.secTitle}>Repeat</span>
                <span className={`${s.pill} ${TONE[sv.tone]}`}><span className={s.pillDot} aria-hidden="true" />{sv.status}</span>
              </div>
              <div className={s.series}>
                <div className={s.seriesHead}>
                  <span className={s.seriesRule}>{sv.rule}</span>
                  <span className={s.seriesPeriod}>{sv.period}</span>
                </div>
                <div className={s.runs}>
                  {sv.runs.map(r => (
                    <Link key={r.id} href={`/marketing/projects/${r.id}`} className={`${s.run}${r.current ? ` ${s.runCur}` : ''}`}>
                      <span>{r.label}</span>
                      <span className={s.runDay}>{r.day}</span>
                      <span style={{ display: 'flex' }}><span className={`${s.pill} ${TONE[r.tone]}`}><span className={s.pillDot} aria-hidden="true" />{r.status}</span></span>
                    </Link>
                  ))}
                </div>
                {can.manage && page.series && page.series.status !== 'done' && page.series.status !== 'cancelled' ? (
                  <div className={s.seriesBtns}>
                    {page.series.status === 'active' ? <button type="button" className={s.btn} disabled={pending} onClick={() => series('pause')}>Pause</button> : null}
                    {page.series.status === 'paused' ? <button type="button" className={s.btn} disabled={pending} onClick={() => series('resume')}>Resume</button> : null}
                    <button type="button" className={`${s.btn} ${s.btnDanger}`} disabled={pending} onClick={() => series('end')}>End series</button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}

          {!flow && view.work.map(w => {
            const live = w.editable && mine?.idx === w.idx && work
            const ww = live ? work : w.work
            return (
              <div key={w.idx}>
                <div className={s.secHead}>
                  <span className={s.secIcon} aria-hidden="true">🎯</span>
                  <span className={s.secTitle}>Stage {w.idx + 1} · {w.name}</span>
                  <span className={`${s.tag}${w.badgeTone === 'done' ? ` ${s.tagDone}` : ''}`}>{w.badge}</span>
                </div>
                <div className={`${s.workBox}${live ? ` ${s.workBoxOpen}` : ''}`}>
                  {w.form.map((f, i) => {
                    const v = ww.vals[f.label]
                    if (f.type === 'Note') return <div key={`note${i}`} className={s.fNote}>{f.label}</div>
                    return (
                      <div key={f.label} className={s.f}>
                        <span className={s.fLabel}>{f.label} <span className={s.fType}>· {f.type}</span></span>
                        {f.type === 'File' ? (
                          <StageFiles files={ww.files.filter(x => x.field === f.label)} live={!!live} busy={pending} label={f.label}
                            onPick={list => sendFiles(f.label, list)} onRemove={dropFile} />
                        ) : null}
                        {INPUT_TYPES.has(f.type) || (f.type === 'File' && (live || (typeof v === 'string' && v) || !ww.files.some(x => x.field === f.label))) ? (
                          !live && f.type === 'File' && typeof v === 'string' && isLink(v) ? (
                            <a className={s.fileChip} href={v} target="_blank" rel="noreferrer">📎 <span>{v}</span></a>
                          ) : (
                            <input
                              className={s.fInput}
                              type={f.type === 'Number' ? 'number' : f.type === 'Date' ? 'date' : f.type === 'File' ? 'url' : 'text'}
                              value={typeof v === 'string' ? v : ''}
                              disabled={!live || pending}
                              placeholder={live ? (f.type === 'File' ? 'or a link — https://…' : 'Fill in…') : '—'}
                              onChange={e => live && setWork(cw => (cw ? { ...cw, vals: { ...cw.vals, [f.label]: e.target.value } } : cw))}
                              onBlur={e => live && saveVal(f, e.target.value.trim())}
                            />
                          )
                        ) : f.type === 'Select' || f.type === 'Multi-select' ? (
                          <ChoiceField field={f} value={v} lists={lists} live={!!live} busy={pending} say={say}
                            onAnswer={next => live && answerChoice(f, next)} onOwn={ownOption(w.idx, f)}
                            onList={(name, opts) => setLists(l => ({ ...l, [name]: opts }))} />
                        ) : f.type === 'Checkbox' ? (
                          <button
                            type="button"
                            className={`${s.box}${v === true ? ` ${s.boxOn}` : ''}`}
                            disabled={!live || pending}
                            aria-pressed={v === true}
                            aria-label={f.label}
                            onClick={() => {
                              if (!live) return
                              const next = v !== true
                              setWork(cw => (cw ? { ...cw, vals: { ...cw.vals, [f.label]: next } } : cw))
                              saveVal(f, next)
                            }}
                          >
                            {v === true ? '✓' : ''}
                          </button>
                        ) : f.type === 'Table' ? (
                          <span className={s.tableSum}>▤ {(f.cols ?? []).map(c => c.name).join(' · ') || 'Table'}</span>
                        ) : null}
                      </div>
                    )
                  })}
                  {w.bare ? (
                    <>
                      <div className={s.f}>
                        <span className={s.fLabel}>What you did</span>
                        <textarea
                          className={s.fArea}
                          rows={3}
                          maxLength={4000}
                          value={ww.notes}
                          disabled={!live || pending}
                          placeholder={live ? 'e.g. Updated price on the banner, exported 1080×1350' : '—'}
                          onChange={e => live && setWork(cw => (cw ? { ...cw, notes: e.target.value } : cw))}
                          onBlur={() => live && saveNotes()}
                        />
                      </div>
                      <div className={s.f}>
                        <span className={s.fLabel}>Files</span>
                        <div className={s.files}>
                          {ww.links.map((l, k) => (
                            <span key={`${l.url}${k}`} className={s.fileChip}>
                              <a href={l.url} target="_blank" rel="noreferrer" style={{ color: 'inherit', textDecoration: 'none', display: 'inline-flex', gap: 6, minWidth: 0 }}>📎 <span>{l.label || l.url}</span></a>
                              {live ? <button type="button" className={s.fileX} aria-label="Remove link" onClick={() => setLinks(ww.links.filter((_, j) => j !== k))}>×</button> : null}
                            </span>
                          ))}
                          {!ww.links.length && !live && !ww.files.some(x => !x.field) ? <span className={s.noFiles}>No files</span> : null}
                        </div>
                        <StageFiles files={ww.files.filter(x => !x.field)} live={!!live} busy={pending} label={w.name}
                          onPick={list => sendFiles(null, list)} onRemove={dropFile} />
                        {live ? (
                          <div className={s.linkAdd}>
                            <input
                              className={`${s.fInput} ${s.linkInput}`}
                              type="url"
                              value={linkDraft}
                              placeholder="https://… (a link to the file)"
                              onChange={e => setLinkDraft(e.target.value)}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  addLink()
                                }
                              }}
                            />
                            <button type="button" className={s.dashBtn} disabled={!linkDraft.trim()} onClick={addLink}>+ Add link</button>
                          </div>
                        ) : null}
                      </div>
                    </>
                  ) : null}
                </div>
              </div>
            )
          })}

          {!view.isSeries ? (
            <>
              <div className={s.freeRule}>
                <div className={s.freeLine} />
                <span className={s.freeLabel}>Free space</span>
                <div className={s.freeLine} />
              </div>
              <div className={s.free}>
                {free.map(b => (
                  <div key={b.id} className={s.block}>
                    <div className={s.blockBody}>
                      {b.type === 'heading' ? (
                        <input className={s.blockHeading} value={b.text} placeholder="Heading" readOnly={!canFree} maxLength={2000}
                          onChange={e => editBlock(b.id, { text: e.target.value })} onBlur={() => canFree && void putBlock(b)} />
                      ) : b.type === 'text' ? (
                        <textarea className={s.blockText} rows={2} value={b.text} placeholder="Write something…" readOnly={!canFree} maxLength={2000}
                          onChange={e => editBlock(b.id, { text: e.target.value })} onBlur={() => canFree && void putBlock(b)} />
                      ) : b.type === 'check' ? (
                        <div className={s.blockCheck}>
                          <button
                            type="button"
                            className={`${s.box}${b.done ? ` ${s.boxOn}` : ''}`}
                            disabled={!canFree}
                            aria-pressed={b.done}
                            aria-label="Done"
                            onClick={() => {
                              const next = { ...b, done: !b.done }
                              editBlock(b.id, { done: next.done })
                              void putBlock(next)
                            }}
                          >
                            {b.done ? '✓' : ''}
                          </button>
                          <input className={`${s.blockCheckText}${b.done ? ` ${s.blockDone}` : ''}`} value={b.text} placeholder="To-do" readOnly={!canFree} maxLength={2000}
                            onChange={e => editBlock(b.id, { text: e.target.value })} onBlur={() => canFree && void putBlock(b)} />
                        </div>
                      ) : (
                        <div className={s.blockDivider} />
                      )}
                    </div>
                    {canFree ? (
                      <button type="button" className={s.blockX} title="Remove" aria-label="Remove" onClick={() => {
                        setFree(cur => cur.filter(x => x.id !== b.id))
                        void putBlock(b, 'remove')
                      }}>✕</button>
                    ) : null}
                  </div>
                ))}
                {canFree ? (
                  <div className={s.freeAdds}>
                    {([['text', '+ Text'], ['heading', '+ Heading'], ['check', '+ Checklist'], ['divider', '+ Divider']] as const).map(([t, label]) => (
                      <button key={t} type="button" className={s.freeAdd} onClick={() => addBlock(t)}>{label}</button>
                    ))}
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </div>

        <aside className={s.trail} aria-label="Audit trail">
          <div className={s.trailHead}>
            <span>Audit trail</span>
            <span className={a.opens}>
              {page.stages.length ? <button type="button" className={a.open} onClick={() => setSheet('map')}>Map</button> : null}
              <button type="button" className={a.open} onClick={() => setSheet('audit')}>Formal log</button>
            </span>
          </div>
          {lines.map(l => (
            <div key={l.id} className={s.trailLine}>
              <div className={s.trailTime}>{l.t}</div>
              {l.text}
            </div>
          ))}
        </aside>
        {sheet ? (
          <ProjectSheet project={page.project.id} track={page.project.trackId} title={page.project.title} page={page} tab={sheet} manage={can.manage}
            onClose={() => setSheet(null)} />
        ) : null}
      </div>

      {modal && cur ? (
        <div className={s.scrim} onClick={() => !pending && setModal(false)}>
          <div className={s.dialog} role="dialog" aria-modal="true" aria-label="Request changes" onClick={e => e.stopPropagation()}>
            <div>
              <div className={s.dialogTitle}>Request changes</div>
              <div className={s.dialogSub}>{cur.name} v{cur.ver} · back to {sendsBackTo ? `${sendsBackTo.name} (${nameOf(page.team, sendsBackTo.owner)})` : nameOf(page.team, cur.owner)}</div>
            </div>
            <textarea className={s.dialogArea} value={reason} maxLength={1000} autoFocus placeholder="What should change? (required)" onChange={e => setReason(e.target.value)} />
            <div className={s.dialogBtns}>
              <button type="button" className={s.dialogBtn} onClick={() => setModal(false)} disabled={pending}>Cancel</button>
              <button type="button" className={`${s.dialogBtn} ${s.dialogOk}`} disabled={pending || !reason.trim()} onClick={() => decide(false)}>Send back</button>
            </div>
          </div>
        </div>
      ) : null}
      {toast ? <div className={s.toast} role="status">{toast}</div> : null}
    </div>
  )
}
