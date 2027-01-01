'use client'

import { useEffect, useState, useTransition, type ReactNode } from 'react'
import { LeadIcon } from '@/components/layout/lead-icons'
import { lookOver, markReply, readExamReply, readQuestion, saveQuestion, takeOut } from '@/lib/leads/exam-actions'
import { BOOKS, LANGS, REDS, TOPICS, faultsOf, handedWords, isRight, questionProblem, redsOf, type Book, type Draft, type ExamLang, type ExamNow, type ExamWhole, type PriceAsk, type Question, type Red, type Result, type Want } from '@/lib/leads/exam/exam'
import { AD_KINDS } from '@/lib/leads/ads'
import { TOOLS } from '@/lib/leads/lookups/list'
import { shrink } from '@/lib/leads/turn/shrink'
import { seenLine } from '@/lib/leads/turn/see'
import { usd } from '@/lib/leads/turn/lists'
import { seconds } from './WhyReply'
import Modal from './ui/Modal'
import Segmented from './ui/Segmented'
import a from './agent.module.css'
import t from './test-chat.module.css'
import x from './exam.module.css'

/** Lead View › AI Agent › Exam (2027-01-03): one question looked over, one written, one reply read and marked by hand. */

const HAND: Record<Want['hand'], string> = { yes: 'A person takes over', no: 'The AI answers itself', either: 'Either will do' }
const filesWords = (f: Want['files']) => (!f ? null : f === 'none' ? 'No file goes with it' : `A ${f.kind} of ${f.of} goes with it`)
const src = (p: { mime: string; data: string }) => `data:${p.mime};base64,${p.data}`

/** The question as the customer's chat has it. */
function Asked({ q, photos, seen = [], children }: { q: Pick<Question, 'asked' | 'cameFrom'>; photos: string[]; seen?: string[]; /** What was answered. */ children?: ReactNode }) {
  const ad = q.cameFrom.ad, last = q.asked.length - 1
  return (
    <div className={x.chat}>
      {ad ? <span className={x.note}>Came from an ad: {[ad.kind, ...ad.products.map(p => p.name)].join(', ')}</span> : null}
      {q.cameFrom.campaigns?.map(c => <span key={c.name} className={x.note}>A campaign runs: {c.name}{c.theme ? `, ${c.theme}` : ''}</span>)}
      {q.asked.map((m, i) => (
        <div key={i} className={a.msg} data-ai={m.who === 'us' || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a picture kept with its question, never at an address */}
          {i === last ? photos.map((p, k) => <img key={k} className={t.photo} src={p} alt={`The customer’s photo${photos.length > 1 ? ` ${k + 1}` : ''}`} />) : null}
          {m.text ? <div className={a.bubble}>{m.text}</div> : null}
          {i === last ? seen.map((w, k) => <span key={k} className={t.saw}><LeadIcon name="eye" size={12} />What the AI saw: {w}</span>) : null}
        </div>
      ))}
      {children}
    </div>
  )
}
const Part = ({ title, children }: { title: string; children: ReactNode }) => <section className={t.part}><h3>{title}</h3>{children}</section>
/** Its photos are read when it is opened: a list carries none. */
function usePhotos(brandId: string, q: Question): string[] {
  const [photos, setPhotos] = useState<string[]>([])
  useEffect(() => {
    let on = true
    if (q.pictures) void readQuestion(brandId, q.id).then(r => { if (on && r.ok) setPhotos(r.data.photos.map(src)) }, () => undefined)
    return () => { on = false }
  }, [brandId, q.id, q.pictures])
  return photos
}
function Answer({ q, today }: { q: Question; today: string[] }) {
  return (
    <Part title="A right answer">
      <p>{q.want.right}</p>
      <ul>{[HAND[q.want.hand], filesWords(q.want.files), q.want.prices === 'none' ? 'No price is given' : null, ...today.map(w => `The POS today: ${w}`)].filter(Boolean).map(w => <li key={w}>{w}</li>)}</ul>
    </Part>
  )
}

export function QuestionWindow({ brandId, question: q, today, left, onClose, onEdit, onOver, onOut }: {
  brandId: string; question: Question; today: string[]; left: number; onClose: () => void; onEdit: (q: Question) => void; onOver: () => Promise<void>; onOut: () => Promise<void>
}) {
  const photos = usePhotos(brandId, q)
  const [why, setWhy] = useState('')
  const [sure, setSure] = useState(false)
  const [busy, go] = useTransition()
  const act = (what: () => ReturnType<typeof takeOut>, then: () => Promise<void>) => go(async () => { const r = await what().catch(() => null); if (r?.ok) await then(); else setWhy(r ? r.reason : 'It did not work. Please try again.') })
  return (
    <Modal open onClose={onClose} width={640} title={`Question ${q.no} · ${q.topic}`} foot={q.usedIn ? <button type="button" className={a.light} onClick={onClose}>Close</button> : (
      <>
        <button type="button" className={`${a.ghost} ${x.first}`} disabled={busy} onClick={() => (sure ? act(() => takeOut(brandId, q.id), onOut) : setSure(true))}>{sure ? 'Take it out for good?' : 'Take out'}</button>
        <button type="button" className={a.light} disabled={busy} onClick={() => onEdit(q)}>Edit</button>
        {q.lookedAt ? <button type="button" className={a.light} onClick={onClose}>Close</button>
          : <button type="button" className={a.dark} disabled={busy} onClick={() => act(() => lookOver(brandId, [q.id], true), onOver)}><LeadIcon name="check" size={14} />{left > 1 ? 'It is right, next' : 'It is right'}</button>}
      </>
    )}>
      <div className={t.body}>
        <Asked q={q} photos={photos} />
        <Answer q={q} today={today} />
        <p className={x.by}>{[BOOKS[q.book].name, LANGS[q.lang], q.lookedAt ? `looked over by ${q.lookedBy || 'somebody'}` : 'nobody has looked it over', q.madeBy && `written by ${q.madeBy}`].filter(Boolean).join(' · ')}</p>
        {why ? <p className={x.warn} role="alert">{why}</p> : null}
      </div>
    </Modal>
  )
}

// ── One reply of an exam ─────────────────────────────────────────────────────

type Whole = Extract<Awaited<ReturnType<typeof readExamReply>>, { ok: true }>['data']
export function ReplyWindow({ brandId, exam, question: q, at, result: r, today, onExam, onClose }: { brandId: string; exam: ExamWhole; question: Question; at: string; result: Result; today: string[]; onExam: (e: ExamNow) => void; onClose: () => void }) {
  const photos = usePhotos(brandId, q)
  const [told, setTold] = useState<Whole | null>(null)
  const [mark, setMark] = useState<'' | 'yes' | 'no'>('')
  const [red, setRed] = useState<Red | ''>('')
  const [note, setNote] = useState('')
  const [why, setWhy] = useState('')
  const [busy, go] = useTransition()
  useEffect(() => {
    let on = true
    if (r.turn) void readExamReply(brandId, r.turn).then(w => { if (on && w.ok) setTold(w.data) }, () => undefined)
    return () => { on = false }
  }, [brandId, r.turn])
  const keep = (m: Parameters<typeof markReply>[3]) => go(async () => { const k = await markReply(brandId, exam.id, at, m).catch(() => null); if (k?.ok) { onExam(k.data); setMark('') } else setWhy(k ? k.reason : 'It was not kept. Please try again.') })
  const right = isRight(r), reds = redsOf(r), faults = faultsOf(r)
  return (
    <Modal open onClose={onClose} width={760} title={`Question ${q.no} · ${q.topic}`} foot={<button type="button" className={a.light} onClick={onClose}>Close</button>}>
      <div className={t.body}>
        <Asked q={q} photos={photos} seen={told?.photos?.map(seenLine)}><div className={a.msg} data-ai="">
          <div className={a.bubble}>{told ? told.reply : '…'}</div>
          {told?.buttons.length ? <div className={t.buttons}>{told.buttons.map(b => <span key={b} className={t.button}>{b}</span>)}</div> : null}
          {told?.shown?.map(f => <span key={f} className={a.meta}>Sent: {f}</span>)}
          <span className={a.meta}>{r.handed ? `To a person: ${handedWords(r.handed).toLowerCase()} · ` : ''}{usd(r.cost)} · {seconds(r.ms)}</span>
        </div></Asked>
        <Part title={r.person ? `${right ? 'Right' : 'Wrong'}, says ${r.person.by}` : right ? 'Right' : reds.length ? 'Over a red line' : 'Wrong'}>
          {reds.map(k => <p key={k} className={x.red}>{REDS[k]}</p>)}
          {faults.map(f => <p key={f}>{f}</p>)}
          {mark ? (
            <div className={x.mark}>
              {mark === 'no' ? <label>Red line<select className={a.input} value={red} onChange={e => setRed(e.target.value as Red | '')}><option value="">None</option>{Object.entries(REDS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select></label> : null}
              <label>Why<input className={a.input} value={note} maxLength={300} onChange={e => setNote(e.target.value)} /></label>
              <button type="button" className={a.dark} disabled={busy || !note.trim()} onClick={() => keep({ right: mark === 'yes', red: mark === 'no' && red ? red : null, why: note })}>Keep</button>
              <button type="button" className={a.light} onClick={() => setMark('')}>Cancel</button>
            </div>
          ) : (
            <div className={x.mark}>
              {right ? <button type="button" className={a.light} onClick={() => setMark('no')}>It is wrong</button> : <button type="button" className={a.light} onClick={() => setMark('yes')}>It is right</button>}
              {r.person ? <button type="button" className={a.ghost} disabled={busy} onClick={() => keep(null)}>Take {r.person.by}’s mark back</button> : null}
            </div>
          )}
          {why ? <p className={x.warn} role="alert">{why}</p> : null}
        </Part>
        <Answer q={q} today={today} />
        <Part title="Looked up">
          {told?.looks.length ? told.looks.map((l, i) => <details key={i} className={t.look}><summary><b>{TOOLS.find(k => k.id === l.tool)?.name}</b><span>{l.asked}</span></summary><pre className={x.sheet}>{l.words}</pre></details>) : <p>{told ? 'Nothing. It answered without one.' : '…'}</p>}
          {told?.stopped.map((k, i) => <p key={i}>Stopped before it went out: “{k.reply}” {k.why.join('. ')}</p>)}
        </Part>
      </div>
    </Modal>
  )
}

// ── A question written ───────────────────────────────────────────────────────

const NO_ASK: PriceAsk = { product: '', layout: '', size: '', fabric: '' }
const PHOTOS_MAX = 5
export function QuestionForm({ brandId, book, question, onClose, onKept }: { brandId: string; book: Book; question: Question | null; onClose: () => void; onKept: () => Promise<void> }) {
  const [d, setD] = useState<Draft>(() => question ? { id: question.id, book: question.book, topic: question.topic, lang: question.lang, asked: question.asked, cameFrom: question.cameFrom, want: question.want, photos: [] }
    : { id: null, book, topic: 'Price', lang: 'en', asked: [{ who: 'customer', text: '' }], cameFrom: {}, want: { right: '', hand: 'no', prices: null, files: null }, photos: [] })
  /** Its own photos, until somebody changes them. */
  const kept = usePhotos(brandId, question ?? ({ id: '', pictures: 0 } as Question))
  const [mine, setMine] = useState<string[] | null>(null)
  const [why, setWhy] = useState('')
  const [busy, go] = useTransition()
  const shown = mine ?? kept, set = (o: Partial<Draft>) => { setD(x => ({ ...x, ...o })); setWhy('') }, setW = (o: Partial<Want>) => set({ want: { ...d.want, ...o } })
  const photos = shown.map(p => ({ mime: 'image/jpeg' as const, data: p.split(',')[1] ?? '' }))
  const save = () => go(async () => {
    const wrong = questionProblem({ ...d, photos })
    if (wrong) { setWhy(wrong); return }
    const r = await saveQuestion(brandId, { ...d, photos }, mine === null && !!question).catch(() => null)
    if (r?.ok) await onKept(); else setWhy(r ? r.reason : 'It was not kept. Please try again.')
  })
  const add = async (files: FileList | null) => {
    const made = await Promise.all([...(files ?? [])].slice(0, PHOTOS_MAX - shown.length).map(shrink))
    if (made.some(p => !p)) setWhy('That photo cannot be opened here. Please use a JPEG or a PNG.')
    setMine([...shown, ...made.filter(p => p !== null)])
  }
  const asks = Array.isArray(d.want.prices) ? d.want.prices : [], file = d.want.files && d.want.files !== 'none' ? d.want.files : null
  return (
    <Modal open onClose={onClose} width={720} title={question ? `Question ${question.no}` : 'A new question'} foot={<><button type="button" className={a.light} onClick={onClose}>Cancel</button><button type="button" className={a.dark} disabled={busy} onClick={save}>{busy ? 'Keeping…' : 'Keep'}</button></>}>
      <div className={`${t.body} ${x.form}`}>
        <div className={x.trio}>
          <label>Book<select className={a.input} value={d.book} onChange={e => set({ book: e.target.value as Book })}>{Object.entries(BOOKS).map(([k, b]) => <option key={k} value={k}>{b.name}</option>)}</select></label>
          <label>Topic<select className={a.input} value={d.topic} onChange={e => set({ topic: e.target.value })}>{[...new Set([...TOPICS, d.topic])].map(k => <option key={k}>{k}</option>)}</select></label>
          <label>Language<select className={a.input} value={d.lang} onChange={e => set({ lang: e.target.value as ExamLang })}>{Object.entries(LANGS).map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select></label>
        </div>
        <fieldset>
          <legend>The chat, the customer last</legend>
          {d.asked.map((m, i) => (
            <div key={i} className={x.line}>
              <select className={a.input} aria-label="Who" value={m.who} onChange={e => set({ asked: d.asked.map((y, k) => (k === i ? { ...y, who: e.target.value as 'customer' | 'us' } : y)) })}><option value="customer">Customer</option><option value="us">Showroom</option></select>
              <textarea className={a.area} rows={1} aria-label="What they write" value={m.text} maxLength={2000} onChange={e => set({ asked: d.asked.map((y, k) => (k === i ? { ...y, text: e.target.value } : y)) })} />
              {d.asked.length > 1 ? <button type="button" className={x.off} title="Take off" aria-label="Take this message off" onClick={() => set({ asked: d.asked.filter((_, k) => k !== i) })}><LeadIcon name="x" size={13} /></button> : null}
            </div>
          ))}
          <div className={x.line}>
            {d.asked.length < 12 ? <button type="button" className={a.ghost} onClick={() => set({ asked: [...d.asked, { who: d.asked.at(-1)?.who === 'customer' ? 'us' : 'customer', text: '' }] })}><LeadIcon name="plus" size={13} />Message</button> : null}
            {shown.length < PHOTOS_MAX ? <label className={a.ghost}><LeadIcon name="image-plus" size={14} />Photo<input type="file" accept="image/*" multiple className={x.file} aria-label="Add a photo" onChange={e => { void add(e.target.files); e.target.value = '' }} /></label> : null}
          </div>
          {shown.length ? <div className={x.pics}>{shown.map((p, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- as in the chat above
            <span key={i}><img src={p} alt={`Photo ${i + 1}`} /><button type="button" title="Take off" aria-label={`Take photo ${i + 1} off`} onClick={() => setMine(shown.filter((_, k) => k !== i))}><LeadIcon name="x" size={11} /></button></span>
          ))}</div> : null}
        </fieldset>
        <label>Came from an ad that sells<select className={a.input} value={d.cameFrom.ad?.kind ?? ''} onChange={e => set({ cameFrom: { ...d.cameFrom, ad: e.target.value ? { kind: e.target.value, products: [] } : undefined } })}><option value="">No ad</option>{AD_KINDS.map(([k, w]) => <option key={k} value={k}>{w}</option>)}</select></label>
        <label>A right answer<textarea className={a.area} rows={3} maxLength={1200} value={d.want.right} onChange={e => setW({ right: e.target.value })} placeholder="What it must say, and what it must not" /></label>
        <div><span>Who answers</span><div><Segmented label="Who answers" value={d.want.hand} onChange={hand => setW({ hand })} options={(Object.keys(HAND) as Want['hand'][]).map(k => ({ value: k, label: HAND[k] }))} /></div></div>
        <fieldset>
          <legend>Prices it must give, read from the POS when it is asked</legend>
          {asks.map((p, i) => (
            <div key={i} className={x.price}>
              {(Object.keys(NO_ASK) as Array<keyof PriceAsk>).map(k => <input key={k} className={a.input} aria-label={`Price ${i + 1}: ${k}`} placeholder={{ product: 'Product', layout: 'L-shape, 2A + L', size: '24, queen', fabric: 'Fabric, leather' }[k]} value={p[k]} maxLength={80} onChange={e => setW({ prices: asks.map((y, j) => (j === i ? { ...y, [k]: e.target.value } : y)) })} />)}
              <button type="button" className={x.off} title="Take off" aria-label={`Take price ${i + 1} off`} onClick={() => setW({ prices: asks.length > 1 ? asks.filter((_, j) => j !== i) : null })}><LeadIcon name="x" size={13} /></button>
            </div>
          ))}
          <div className={x.line}>
            {asks.length < 3 && d.want.prices !== 'none' ? <button type="button" className={a.ghost} onClick={() => setW({ prices: [...asks, NO_ASK] })}><LeadIcon name="plus" size={13} />Price</button> : null}
            {!asks.length ? <label className={x.tick}><input type="checkbox" checked={d.want.prices === 'none'} onChange={e => setW({ prices: e.target.checked ? 'none' : null })} />It must give no price</label> : null}
          </div>
        </fieldset>
        <div className={x.trio}>
          <label>File<select className={a.input} value={file ? file.kind : d.want.files === 'none' ? 'none' : ''} onChange={e => { const k = e.target.value; setW({ files: k === 'photo' || k === 'video' ? { kind: k, of: file?.of ?? '' } : k === 'none' ? 'none' : null }) }}><option value="">Does not matter</option><option value="photo">A photo goes with it</option><option value="video">A video goes with it</option><option value="none">No file goes with it</option></select></label>
          {file ? <label>Of<input className={a.input} value={file.of} maxLength={80} placeholder="Product" onChange={e => setW({ files: { ...file, of: e.target.value } })} /></label> : null}
        </div>
        {why ? <p className={x.warn} role="alert">{why}</p> : null}
      </div>
    </Modal>
  )
}
