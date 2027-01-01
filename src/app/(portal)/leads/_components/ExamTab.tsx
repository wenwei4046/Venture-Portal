'use client'

import { useCallback, useEffect, useRef, useState, useTransition } from 'react'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import { openExams, readExam, startExam, stepExam, stopExam, type ExamBook } from '@/lib/leads/exam-actions'
import { BOOKS, BRAINS, LANGS, PASS, REDS, brainName, byTopic, estimate, faultsOf, isRight, ready, redsOf, repliesOf, scoreOf, triedBefore, type Book, type Exam, type ExamNow, type ExamWhole, type Question, type Result } from '@/lib/leads/exam/exam'
import { usd, type Spend } from '@/lib/leads/turn/lists'
import { QuestionForm, QuestionWindow, ReplyWindow } from './ExamWindows'
import { PaneHead, when } from './RepliesPanes'
import Segmented from './ui/Segmented'
import a from './agent.module.css'
import s from './tools.module.css'
import x from './exam.module.css'

/**
 * Lead View › AI Agent › Exam (2027-01-03, PR 6 of the agent's plan): made-up customers' messages, each asked three times, and whether the AI may go on. Somebody
 * looks a question over before it is ever asked. An exam is sat by the SAVED rules, a handful of replies at a time, by this page: closed, it waits and goes on from
 * there. What stands beside Start is what it costs, before anybody presses it.
 */
type At = 'exam' | 'past' | Book
const ICON: Record<Book, LeadIconName> = { practice: 'book-open', fresh: 'refresh-cw', locked: 'lock' }
const n = (v: number) => v.toLocaleString('en')
const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
/** One step asks eight and takes about half a minute. */
const minutes = (replies: number) => Math.max(1, Math.round(replies / 8 / 2))

export default function ExamTab({ brandId, brandName, spend, canManage, unsaved }: { brandId: string; brandName: string; spend: Spend | null; canManage: boolean; /** The page holds changes that are not saved: no exam has them. */ unsaved: boolean }) {
  const [at, setAt] = useState<At>('exam')
  const [book, setBook] = useState<ExamBook | null>(null)
  const [exam, setExam] = useState<ExamWhole | null>(null)
  const [why, setWhy] = useState('')
  const [going, setGoing] = useState(false)
  const here = useRef(true), stop = useRef(false)

  /** A step brings the marks; the questions stay as they were read. */
  const moved = (e: ExamNow) => setExam(was => (was ? { ...was, ...e } : was))
  const load = useCallback(async () => {
    const r = await openExams(brandId).catch(() => null)
    if (!here.current) return
    if (!r?.ok) { setWhy(r ? r.reason : 'The exam could not be opened. Please try again.'); return }
    setBook(r.data)
    return r.data
  }, [brandId])
  useEffect(() => {
    here.current = true
    if (canManage) void load().then(b => { const e = b?.exams.find(e => e.state === 'running') ?? b?.exams[0]; if (e) void readExam(brandId, e.id).then(r => { if (here.current && r.ok) setExam(r.data) }) })
    return () => { here.current = false; stop.current = true }
  }, [brandId, canManage, load])
  useEffect(() => {
    if (!going) return
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [going])

  const run = async (id: number, done: number) => {
    stop.current = false; setGoing(true); setWhy('')
    for (let had = done, still = 0, first = done === 0; here.current && !stop.current; first = false) {
      const r = await stepExam(brandId, id, first).catch(() => null)
      if (!here.current) return
      if (!r?.ok) { setWhy(r ? r.reason : 'The connection was lost. Press Continue.'); break }
      moved(r.data)
      if (r.data.state !== 'running') break
      // Claude is busy, or the rest is with another browser: it is given time, two minutes of it.
      if (r.data.done > had) still = 0
      else if (++still > 12) { setWhy('Claude has not answered for two minutes. What is done is kept: press Continue later.'); break }
      else await wait(10_000)
      had = r.data.done
    }
    setGoing(false)
    void load()
  }
  const begin = async (start: Parameters<typeof startExam>[1]) => {
    setWhy('')
    const r = await startExam(brandId, start).catch(() => null)
    if (!r?.ok) { setWhy(r ? r.reason : 'It did not begin. Please try again.'); return }
    const e = await readExam(brandId, r.data.id).catch(() => null)
    if (!e?.ok) { setWhy('It began, and could not be read. Open this page again and press Continue.'); return }
    setExam(e.data)
    void run(r.data.id, 0)
  }
  const halt = async () => { stop.current = true; if (!exam) return; const r = await stopExam(brandId, exam.id).catch(() => null); if (r?.ok) moved(r.data); void load() }
  const show = async (id: number) => { setAt('exam'); if (exam?.id === id) return; const r = await readExam(brandId, id); if (r.ok) setExam(r.data); else setWhy(r.reason) }

  if (!canManage) return <p className={s.none}>The exam needs Lead View · Manage.</p>
  const live = book?.exams.find(e => e.state === 'running'), count = (b: Book) => book?.questions.filter(q => q.book === b && !q.usedIn) ?? []
  const nav = (id: At, icon: LeadIconName, name: string, side: string, rust = false) => (
    <button key={id} type="button" className={a.navBtn} aria-current={id === at} onClick={() => setAt(id)}><LeadIcon name={icon} size={15} /><span className={a.navL}>{name}</span>{side ? <span className={a.navN} data-rust={rust || undefined}>{side}</span> : null}</button>
  )
  return (
    <div className={a.split}>
      <div className={`${a.nav} ${s.nav}`}>
        <span className={s.group}>Exam</span>
        {nav('exam', 'file-check-2', 'Exam', live || going ? 'Running' : '', true)}
        {nav('past', 'history', 'Past exams', book?.exams.length ? String(book.exams.length) : '')}
        <span className={s.group}>Questions</span>
        {(Object.keys(BOOKS) as Book[]).map(b => { const l = count(b), left = l.filter(q => !q.lookedAt).length; return nav(b, ICON[b], BOOKS[b].name, left ? `${left} left` : l.length ? String(l.length) : '', left > 0) })}
      </div>
      <div className={`${a.col} ${s.col}`}>
        {why ? <p className={s.why} role="alert">{why}</p> : null}
        {!book ? (why ? null : <p className={s.line}>Opening…</p>)
          : at === 'exam' ? <ExamPane key={exam?.id ?? 0} brandId={brandId} brandName={brandName} book={book} exam={exam} going={going} spend={spend} unsaved={unsaved} onStart={begin} onGo={() => exam && run(exam.id, exam.done)} onStop={halt} onExam={moved} />
            : at === 'past' ? <PastPane exams={book.exams} onShow={show} />
              : <BookPane key={at} brandId={brandId} id={at} book={book} onChange={load} />}
      </div>
    </div>
  )
}

// ── The exam ─────────────────────────────────────────────────────────────────

function ExamPane({ brandId, brandName, book, exam, going, spend, unsaved, onStart, onGo, onStop, onExam }: {
  brandId: string; brandName: string; book: ExamBook; exam: ExamWhole | null; going: boolean; spend: Spend | null; unsaved: boolean
  onStart: (o: Parameters<typeof startExam>[1]) => Promise<void>; onGo: () => void; onStop: () => void; onExam: (e: ExamNow) => void
}) {
  const [again, setAgain] = useState(false)
  const running = exam?.state === 'running', start = !exam || again
  return (
    <>
      <PaneHead icon="file-check-2" title={start ? `Exam · ${brandName}` : `${exam.whole ? 'Exam' : 'Practice'} ${exam.no}`}>
        <span className={s.wait} title="Nothing of an exam reaches a customer.">No customers</span>
        {!start && !running ? <button type="button" className={a.addBtn} onClick={() => setAgain(true)}><LeadIcon name="plus" size={14} />New exam</button> : null}
      </PaneHead>
      {start ? <Start book={book} spend={spend} unsaved={unsaved} onStart={async o => { await onStart(o); setAgain(false) }} onCancel={exam ? () => setAgain(false) : null} />
        : <Sitting brandId={brandId} exam={exam} today={book.today} going={going} onGo={onGo} onStop={onStop} onExam={onExam} />}
    </>
  )
}

function Start({ book, spend, unsaved, onStart, onCancel }: { book: ExamBook; spend: Spend | null; unsaved: boolean; onStart: (o: Parameters<typeof startExam>[1]) => Promise<void>; onCancel: (() => void) | null }) {
  const [whole, setWhole] = useState<'whole' | 'practice'>('whole')
  const [brain, setBrain] = useState(0)
  const [changed, setChanged] = useState('')
  const [busy, go] = useTransition()
  const all = whole === 'whole', is = ready(book.questions, all), cost = estimate(is.replies, book.exams), past = book.exams.some(e => e.whole), same = triedBefore(book.exams, book.now, BRAINS[brain])
  const used = spend?.exam ?? book.exams.reduce((t, e) => t + e.cost, 0), max = spend?.max.exam ?? 100
  const why = is.why || (used >= max ? 'The limit for exams is reached: Tools › Spending.' : past && !changed.trim() ? 'Write what was changed first.' : '')
  return (
    <>
      <div className={a.field}>
        <div><Segmented label="How much" value={whole} onChange={setWhole} options={[{ value: 'whole', label: 'Whole exam' }, { value: 'practice', label: 'Practice only' }]} /></div>
        <p className={s.line}>{all ? `Every question three times. Passed when no reply crosses a red line and ${PASS * 100}% of the questions are right each time.` : 'The practice book once, to see what goes wrong for less. It passes nobody.'}</p>
      </div>
      <label className={a.field}><span className={a.label}>Model</span><select className={`${a.input} ${x.brain}`} value={brain} onChange={e => setBrain(Number(e.target.value))}>{BRAINS.map((b, i) => <option key={b.name} value={i}>{b.name}{i ? '' : ' (answers today)'}</option>)}</select></label>
      <label className={a.field}>
        <span className={a.label}>{past ? 'What was changed since the last one' : 'A note, if you want one'}</span>
        <textarea className={a.area} rows={2} maxLength={600} value={changed} onChange={e => setChanged(e.target.value)} placeholder="e.g. a fixed answer on instalments" />
      </label>
      {same ? <p className={x.warn}>These very rules sat exam {same.no} with this model and did not pass.</p> : null}
      {unsaved ? <p className={x.warn}>The page holds changes that are not saved. An exam is sat by the saved rules: save first, or they are not in it.</p> : null}
      <div className={x.start}>
        <button type="button" className={a.dark} disabled={!!why || busy} onClick={() => go(() => onStart({ whole: all, model: BRAINS[brain].model, effort: BRAINS[brain].effort, changed }))}><LeadIcon name="play" size={14} />{busy ? 'Beginning…' : 'Start'}</button>
        {onCancel ? <button type="button" className={a.light} onClick={onCancel}>Cancel</button> : null}
        <span><b>About {usd(Math.round(cost * 2) / 2)}</b> · {n(is.questions)} questions, {n(is.replies)} replies · about {minutes(is.replies) === 1 ? 'a minute' : `${minutes(is.replies)} minutes`} with this page open</span>
        <span>{usd(used)} of {usd(max)} for exams used</span>
      </div>
      {why ? <p className={x.warn} role="status">{why}</p> : null}
    </>
  )
}

/** One under way, or over. */
function Sitting({ brandId, exam, today, going, onGo, onStop, onExam }: { brandId: string; exam: ExamWhole; today: Record<string, string[]>; going: boolean; onGo: () => void; onStop: () => void; onExam: (e: ExamNow) => void }) {
  const [which, setWhich] = useState<'wrong' | 'all'>('wrong')
  const [open, setOpen] = useState<{ q: Question; key: string } | null>(null)
  const running = exam.state === 'running', score = scoreOf(exam), topics = byTopic(exam)
  const replies = exam.questions.flatMap(q => repliesOf(exam, q.id).flatMap(r => (r.result?.judge ? [{ q, ...r, result: r.result as Result }] : []))), wrong = replies.filter(r => !isRight(r.result)).sort((p, q) => redsOf(q.result).length - redsOf(p.result).length || p.q.no - q.q.no)
  const rows = which === 'wrong' ? wrong : replies, at = open ? exam.results[open.key] : undefined
  return (
    <>
      <div className={x.verdict} data-is={running ? 'run' : exam.state === 'stopped' || !exam.whole ? 'none' : score.passed ? 'yes' : 'no'}>
        <b>{running ? `${n(exam.done)} of ${n(exam.replies)}` : exam.state === 'stopped' ? 'Stopped' : !exam.whole ? `${score.right} of ${score.of} right` : score.passed ? 'Passed' : 'Not passed'}</b>
        {running ? <div className={s.bar} role="progressbar" aria-label="Exam" aria-valuenow={exam.done} aria-valuemax={exam.replies}><i style={{ width: `${(exam.done / exam.replies) * 100}%` }} /></div> : null}
        <span>{running ? null : exam.whole ? `${score.right} of ${score.of} questions right each time, ${Math.ceil(score.of * PASS)} are needed · ` : ''}<em data-bad={score.reds > 0 || undefined}>{score.reds ? `${score.reds} ${score.reds === 1 ? 'reply' : 'replies'} over a red line` : 'No red line crossed'}</em> · {usd(exam.cost)}</span>
        {running ? <span className={x.go}>{going ? <>Keep this page open.<button type="button" className={a.light} onClick={onStop}>Stop</button></> : <><button type="button" className={a.dark} onClick={onGo}><LeadIcon name="play" size={14} />Continue</button><button type="button" className={a.light} onClick={onStop}>Stop</button></>}</span> : null}
      </div>
      <p className={s.line}>{brainName(exam)} · {when(exam.startedAt)}{exam.startedBy ? `, ${exam.startedBy}` : ''}{exam.changed ? ` · ${exam.changed}` : ''}{exam.why ? ` · ${exam.why}` : ''}</p>
      {topics.length ? (
        <div className={a.field}>
          <span className={a.label}>By topic</span>
          <div className={x.topics}>{topics.map(t => <div key={t.topic} data-bad={t.reds > 0 || undefined}><span>{t.topic}</span><b>{t.right} of {t.of}</b>{t.reds ? <em>{t.reds} red</em> : <em />}</div>)}</div>
        </div>
      ) : null}
      {replies.length ? (
        <div className={a.field}>
          <div className={x.head}><span className={a.label}>Replies</span><Segmented label="Which replies" value={which} onChange={setWhich} options={[{ value: 'wrong', label: `Wrong ${wrong.length}` }, { value: 'all', label: `All ${replies.length}` }]} /></div>
          {rows.length ? <div className={x.rows}>{rows.map(r => (
            <button key={r.key} type="button" className={x.reply} onClick={() => setOpen({ q: r.q, key: r.key })}>
              <span>{r.q.no}{exam.times > 1 ? <small> · {r.n}</small> : null}</span>
              <span><b>{r.q.asked.at(-1)?.text || 'A photo'}</b>{isRight(r.result) ? <small>{r.q.topic}</small> : <small data-bad="">{[...redsOf(r.result).map(k => `${REDS[k]}.`), ...faultsOf(r.result)].join(' ')}</small>}</span>
              {redsOf(r.result).length ? <em data-is="red">Red line</em> : isRight(r.result) ? <em data-is="yes">Right</em> : <em>Wrong</em>}
            </button>
          ))}</div> : <p className={s.ok}>{running ? 'None so far.' : 'None.'}</p>}
        </div>
      ) : null}
      {open && at ? <ReplyWindow key={open.key} brandId={brandId} exam={exam} question={open.q} at={open.key} result={at} today={today[open.q.id] ?? []} onExam={onExam} onClose={() => setOpen(null)} /> : null}
    </>
  )
}

function PastPane({ exams, onShow }: { exams: Exam[]; onShow: (id: number) => void }) {
  return (
    <>
      <PaneHead icon="history" title="Past exams" />
      {exams.length ? <div className={x.rows}>{exams.map(e => (
        <button key={e.id} type="button" className={x.past} onClick={() => onShow(e.id)}>
          <span>{e.whole ? 'Exam' : 'Practice'} {e.no}<small>{when(e.startedAt)}</small></span>
          <span>{e.changed || <i>Nothing was written</i>}<small>{brainName(e)}</small></span>
          <span>{e.score.of ? `${e.score.right} of ${e.score.of}` : ''}<small>{usd(e.cost)}</small></span>
          <em data-is={e.state === 'done' && e.whole ? (e.score.passed ? 'yes' : 'red') : undefined}>{e.state === 'running' ? 'Running' : e.state === 'stopped' ? 'Stopped' : !e.whole ? 'Practice' : e.score.passed ? 'Passed' : 'Not passed'}</em>
        </button>
      ))}</div> : <p className={s.line}>None yet.</p>}
    </>
  )
}

// ── A book of questions ──────────────────────────────────────────────────────

function BookPane({ brandId, id, book, onChange }: { brandId: string; id: Book; book: ExamBook; onChange: () => Promise<unknown> }) {
  const [open, setOpen] = useState<string | null>(null)
  const [edit, setEdit] = useState<Question | 'new' | null>(null)
  const all = book.questions.filter(q => q.book === id), rows = [...all.filter(q => !q.usedIn), ...all.filter(q => q.usedIn)], left = rows.filter(q => !q.lookedAt && !q.usedIn), one = rows.find(q => q.id === open)
  const noOf = (exam: number | null) => book.exams.find(e => e.id === exam)?.no
  /** The next one that waits, after this one; else the window closes. */
  const next = (from: string) => { const i = rows.findIndex(q => q.id === from), l = [...rows.slice(i + 1), ...rows.slice(0, i)].filter(q => !q.lookedAt && !q.usedIn); setOpen(l[0]?.id ?? null) }
  return (
    <>
      <PaneHead icon={ICON[id]} title={BOOKS[id].name}>
        {left.length ? <button type="button" className={a.addBtn} onClick={() => setOpen(left[0].id)}><LeadIcon name="check" size={14} />Look over {left.length}</button> : null}
        <button type="button" className={a.addBtn} onClick={() => setEdit('new')}><LeadIcon name="plus" size={14} />Question</button>
      </PaneHead>
      <p className={s.does}>{BOOKS[id].about}</p>
      {rows.length ? <div className={x.rows}>{rows.map(q => (
        <button key={q.id} type="button" className={x.question} onClick={() => setOpen(q.id)}>
          <span>{q.no}</span>
          <span><b>{q.asked.at(-1)?.text || 'A photo'}</b><small>{q.topic} · {LANGS[q.lang]}{q.pictures ? ` · ${q.pictures === 1 ? 'a photo' : `${q.pictures} photos`}` : ''}</small></span>
          {q.usedIn ? <em>Exam {noOf(q.usedIn) ?? ''}</em> : q.lookedAt ? <em data-is="yes">{q.lookedBy || 'Looked over'}</em> : <em data-is="wait">To look over</em>}
        </button>
      ))}</div> : <p className={s.line}>None yet.</p>}
      {one ? <QuestionWindow key={one.id} brandId={brandId} question={one} today={book.today[one.id] ?? []} left={left.length} onClose={() => setOpen(null)} onEdit={q => { setOpen(null); setEdit(q) }} onOver={async () => { next(one.id); await onChange() }} onOut={async () => { setOpen(null); await onChange() }} /> : null}
      {edit ? <QuestionForm brandId={brandId} book={id} question={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onKept={async () => { setEdit(null); await onChange() }} /> : null}
    </>
  )
}
