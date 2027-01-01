'use server'

import type { SupabaseClient } from '@supabase/supabase-js'
import { requireActionOn } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import type { LeadOutcome } from './actions'
import { settingsOf } from './agent'
import { memoryOf } from './agent-memory'
import { BRAINS, questionProblem, scoreOf, type Brain, type Draft, type Exam, type ExamNow, type ExamWhole, type Question, type Result } from './exam/exam'
import { codeMarks, expectedWords, judgePrompt, readJudged, wantProblem, worldOf, type Told } from './exam/marks'
import type { Catalogue } from './lookups/catalogue'
import { keep, openAgent, versionsSent, type Opened } from './turn/book'
import { PHOTOS_MAX } from './turn/chat-photos'
import { answerTurn, type Said } from './turn/loop'
import { askClaude, judge, lookAt } from './turn/model'
import { pictureOf } from './turn/picture'
import { partsOf, recordOf } from './turn/record'
import { rulesPrompt, type Rules } from './turn/rules'
import type { Part } from './turn/versions'

/**
 * AI Agent › Exam (2027-01-03, PR 6 of its plan; mig 20270103040000): made-up customers' messages put to the AI as it is saved, and each reply marked. The browser
 * asks for one step after another, each a handful of replies, kept as they come, so a closed page loses nothing. Nothing here reaches a customer. Every action
 * stands behind Lead View · Manage on the AI Agent page; the database asks again, and that a person is signed in.
 */

type Db = SupabaseClient
const db = async () => (await createClient()) as unknown as Db
type No = { ok: false; reason: string }
const no = (e: { code?: string; message: string }): No => ({
  ok: false, reason: ['22023', 'P0002', '42501'].includes(e.code ?? '') ? e.message : e.code === 'PGRST202' || e.code === '42883' ? 'Lead View’s database is not set up yet.' : e.code === '23514' ? 'That does not fit. Shorten it, or use fewer photos.' : 'It did not work. Please try again.',
})
const SHUT: No = { ok: false, reason: 'The products could not be read. Please try again.' }

interface Ran { exam: ExamNow; todo: Array<{ key: string; n: number; question: string; turn: number | null }>; questions: Record<string, Question>; told: Record<string, Told> }
const run = (c: Db, brandId: string, data: object) => c.rpc('lead_exam_run', { p_brand: brandId, p_data: data }) as unknown as Promise<{ data: Ran; error: null } | { data: null; error: { code?: string; message: string } }>

/** The brand as it is saved: an exam is sat by nothing else. */
function asSaved({ persona, more }: Opened): Rules {
  return { persona, settings: settingsOf(more.settings, persona.goal), answers: more.answers, playbook: more.playbook, memory: memoryOf(more).memory }
}
const hashes = (rules: Rules, brain: Brain, known: Record<string, number> = {}) => versionsSent(partsOf(rules, brain.model, brain.effort), known)

// ── The tab ──────────────────────────────────────────────────────────────────

export interface ExamBook {
  questions: Question[]; exams: Exam[]
  /** What the POS gives today for each question that asks a price, by its id. */
  today: Record<string, string[]>
  /** The saved rules, lessons, look-ups and model, by their hash: what has been tried before is told by these. */
  now: Partial<Record<Part, string>>
}
export async function openExams(brandId: string): Promise<LeadOutcome<ExamBook>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const c = await db()
  const [o, r] = await Promise.all([openAgent(c, brandId), c.rpc('lead_exam', { p_brand: brandId })])
  if (r.error) return no(r.error)
  if (!o.ok || !o.data.cat) return SHUT
  const { questions, exams } = r.data as Pick<ExamBook, 'questions' | 'exams'>, { cat } = o.data
  return { ok: true, data: { questions, exams, today: todayOf(cat, questions), now: Object.fromEntries(hashes(asSaved(o.data), BRAINS[0]).map(v => [v.part, v.hash])) } }
}
const todayOf = (cat: Catalogue, questions: Question[]) => Object.fromEntries(questions.flatMap(q => { const w = expectedWords(worldOf(cat, q).cat, q.want); return w.length ? [[q.id, w]] : [] }))

/** One with its photos; one exam with every mark; one reply whole. */
const whole = async <T>(brandId: string, what: object): Promise<LeadOutcome<T>> => {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const { data, error } = await (await db()).rpc('lead_exam', { p_brand: brandId, p_what: what })
  return error ? no(error) : data ? { ok: true, data: data as T } : { ok: false, reason: 'That is not there any more.' }
}
export async function readQuestion(brandId: string, question: string): Promise<LeadOutcome<Question>> { return whole(brandId, { question }) }
export async function readExam(brandId: string, exam: number): Promise<LeadOutcome<ExamWhole>> { return whole(brandId, { exam }) }
export async function readExamReply(brandId: string, turn: number): Promise<LeadOutcome<Told & { cost: number; ms: number }>> { return whole(brandId, { turn }) }

// ── Questions ────────────────────────────────────────────────────────────────

const write = async (brandId: string, data: object): Promise<LeadOutcome<{ id?: string }>> => {
  const { data: kept, error } = await (await db()).rpc('lead_exam_question', { p_brand: brandId, p_data: data })
  return error ? no(error) : { ok: true, data: kept as { id?: string } }
}
/** Made or changed. It waits to be looked over, by somebody who reads it as a customer would. */
export async function saveQuestion(brandId: string, draft: Draft, samePhotos = false): Promise<LeadOutcome<{ id?: string }>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const wrong = questionProblem(draft)
  if (wrong) return { ok: false, reason: wrong }
  const photos = draft.photos.map(p => pictureOf(p.data))
  if (photos.some(p => !p)) return { ok: false, reason: 'One of the photos cannot be used. Please use a JPEG or a PNG.' }
  const o = await openAgent(await db(), brandId)
  if (!o.ok || !o.data.cat) return SHUT
  const unfit = wantProblem(worldOf(o.data.cat, draft).cat, draft.want)
  if (unfit) return { ok: false, reason: unfit }
  const { id, book, topic, lang, asked, cameFrom, want } = draft
  return write(brandId, { id, book, topic, lang, asked: asked.map(t => ({ who: t.who, text: t.text.trim().slice(0, 2000) })), cameFrom, want: { ...want, right: want.right.trim().slice(0, 1200) }, ...(samePhotos ? {} : { photos }) })
}
export async function lookOver(brandId: string, questions: string[], on: boolean): Promise<LeadOutcome<{ id?: string }>> { await requireActionOn('/leads/ai', 'leads', 'manage'); return write(brandId, { looked: questions, on }) }
export async function takeOut(brandId: string, question: string): Promise<LeadOutcome<{ id?: string }>> { await requireActionOn('/leads/ai', 'leads', 'manage'); return write(brandId, { id: question, out: true }) }

// ── An exam ──────────────────────────────────────────────────────────────────

export async function startExam(brandId: string, { whole: all, model, effort, changed }: { whole: boolean; model: string; effort: string; changed: string }): Promise<LeadOutcome<Exam>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const brain = BRAINS.find(b => b.model === model && b.effort === effort)
  if (!brain) return { ok: false, reason: 'That model does not sit exams.' }
  const c = await db(), [o, l] = await Promise.all([openAgent(c, brandId), c.rpc('lead_exam', { p_brand: brandId })])
  if (l.error) return no(l.error)
  if (!o.ok || !o.data.cat) return SHUT
  // What the POS says changed since a question was written: then the question is wrong, not the AI.
  const questions = (l.data as Pick<ExamBook, 'questions'>).questions.filter(q => q.book === 'practice' || all), rules = asSaved(o.data), cat = o.data.cat
  const unfit = questions.flatMap(q => { const why = q.usedIn ? null : wantProblem(worldOf(cat, q).cat, q.want); return why ? [`Question ${q.no}: ${why}`] : [] })
  if (unfit.length) return { ok: false, reason: `${unfit.slice(0, 3).join(' ')}${unfit.length > 3 ? ` And ${unfit.length - 3} more.` : ''} Change the question, or take it out.` }
  if (!rules.settings.photos && questions.some(q => q.pictures)) return { ok: false, reason: 'Some questions have a photo, and customers’ photos are off: Tools › Customers’ photos.' }
  const { data, error } = await run(c, brandId, { start: { whole: all, fresh: 20, model: brain.model, effort: brain.effort, changed: changed.slice(0, 600) } })
  return error ? no(error) : { ok: true, data: data.exam }
}

/** How many at a time: one first, which leaves the rules with Anthropic for the others to read at a twentieth. */
const AT_ONCE = 8
/** After this the marking waits for the next step: the page's own time is a minute. */
const MARK_BY = 40_000, ENDS = 55_000
const BUSY = /^(?:429|5\d\d)\b|^It took too long/
/** What the API said, in words for the page. */
const downWords = (w: string) => (/credit balance/i.test(w) ? 'The Anthropic account has no credit left.' : /^401/.test(w) ? 'The API key is not accepted.' : /^40[34]/.test(w) ? 'This account may not use that model.' : w)
const wordsIn = (s: Said & { ok: true }) => s.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).at(-1) ?? ''

export async function stepExam(brandId: string, id: number, first: boolean): Promise<LeadOutcome<ExamNow>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const from = Date.now(), c = await db()
  const t = await run(c, brandId, { exam: id, take: first ? 1 : AT_ONCE, whole: true })
  if (t.error) return no(t.error)
  const { exam, todo, questions, told } = t.data
  if (exam.state !== 'running') return { ok: true, data: exam }
  // Nothing left, or all of it with another browser.
  if (!todo.length) return exam.done < exam.replies ? { ok: true, data: exam } : end(c, brandId, exam, 'done')
  const free = (keys: string[]) => run(c, brandId, { exam: id, free: keys, whole: true })

  const o = await openAgent(c, brandId)
  if (!o.ok || !o.data.cat) { await free(todo.map(x => x.key)); return SHUT }
  const rules = asSaved(o.data), brain = { model: exam.model, effort: exam.effort }, { cat, persona, known } = o.data
  const sent = hashes(rules, brain, known), moved = sent.find(v => exam.versions[v.part] && exam.versions[v.part]!.hash !== v.hash)
  if (moved) return end(c, brandId, exam, 'stopped', 'The AI’s rules were changed while it ran. Start again with them as they are now.')

  const ask = askClaude(rulesPrompt(rules), rules.settings.toolsOff, brain), versions: ExamNow['versions'] = { ...exam.versions }
  let down = ''
  const mark = async (q: Question, said: Told): Promise<{ judge?: Result['judge']; took: number }> => {
    const left = ENDS - (Date.now() - from)
    if (Date.now() - from > MARK_BY) return { took: 0 }
    const j = await judge(judgePrompt(persona.brandName, q, said, worldOf(cat, q).cat, rules.answers), left)
    if (!j.ok) { down = j.words || 'It took too long.'; return { took: 0 } }
    return { judge: readJudged(wordsIn(j)) ?? undefined, took: j.cost }
  }
  const done = await Promise.all(todo.map(async (x): Promise<[string, object] | null> => {
    const q = questions[x.question]
    if (x.turn) { const said = told[x.turn], m = said ? await mark(q, said) : { took: 0 }; return m.judge || m.took ? [x.key, m] : null }
    // As a real chat's: of five photos at once the newest three are looked at, and the others are only known to have come.
    const world = worldOf(cat, q), all = q.photos.map(p => pictureOf(p.data)).filter(p => p !== null), pictures = all.slice(-PHOTOS_MAX)
    const turns = [...q.asked.slice(0, -1), ...all.slice(pictures.length).map(() => ({ who: 'customer' as const, text: '[Photo]' })), q.asked.at(-1)!]
    const a = await answerTurn({ cat: world.cat, rules, customer: null, ad: world.ad, turns, photos: pictures.length ? { count: pictures.length, see: lookAt(persona.brandName, pictures, brain) } : null, spent: null, ask })
    // Claude could not be reached: that is no answer of the AI's, and it is asked again.
    if (a.handed === 'down') { down = a.words || 'It took too long.'; return null }
    const record = recordOf(a, 1, true, true), k = await keep(c, brandId, { turn: record, versions: sent })
    if (k.ok) for (const v of sent) { const nr = k.versions[v.part]; if (nr) versions[v.part] = { no: nr, hash: v.hash } }
    const m = await mark(q, { ...record.told, handed: record.handed })
    return [x.key, { turn: k.ok ? k.turn : null, handed: record.handed, cost: record.cost, ms: record.ms, code: codeMarks(q, a, world.cat), ...(m.judge ? { judge: m.judge } : {}), took: a.cost + m.took }]
  }))
  const kept = done.filter(x => x !== null), keys = new Set(kept.map(x => x[0]))
  const r = await run(c, brandId, { exam: id, keep: Object.fromEntries(kept), free: todo.map(x => x.key).filter(k => !keys.has(k)), versions, whole: true })
  if (r.error) return no(r.error)
  // Too many at once, or Claude busy: the page waits a little and asks again. Anything else somebody has to see to.
  if (!kept.length && !BUSY.test(down)) return { ok: false, reason: `Claude did not answer. ${downWords(down)}`.trim() }
  return r.data.exam.state === 'running' && r.data.exam.done >= r.data.exam.replies ? end(c, brandId, r.data.exam, 'done') : { ok: true, data: r.data.exam }
}

async function end(c: Db, brandId: string, exam: ExamNow, state: 'done' | 'stopped', why = ''): Promise<LeadOutcome<ExamNow>> {
  const { data, error } = await run(c, brandId, { exam: exam.id, state, why, score: scoreOf(exam), whole: true })
  return error ? no(error) : { ok: true, data: data.exam }
}
export async function stopExam(brandId: string, id: number): Promise<LeadOutcome<ExamNow>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const c = await db(), t = await run(c, brandId, { exam: id, whole: true })
  return t.error ? no(t.error) : t.data.exam.state === 'running' ? end(c, brandId, t.data.exam, 'stopped', 'Stopped by hand.') : { ok: true, data: t.data.exam }
}

/** A person's own mark of one reply, over the two others, or taken back; the result is counted again. */
export async function markReply(brandId: string, id: number, key: string, mark: Pick<NonNullable<Result['person']>, 'right' | 'red' | 'why'> | null): Promise<LeadOutcome<ExamNow>> {
  await requireActionOn('/leads/ai', 'leads', 'manage')
  const c = await db(), person = mark && { right: mark.right, red: mark.right ? null : mark.red, why: mark.why.trim().slice(0, 300) }
  const t = await run(c, brandId, { exam: id, key, person, whole: true })
  if (t.error) return no(t.error)
  const s = await run(c, brandId, { exam: id, score: scoreOf(t.data.exam), whole: true })
  return s.error ? no(s.error) : { ok: true, data: s.data.exam }
}
