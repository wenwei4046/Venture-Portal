// The Content Tracker (2026-12-20, mig 20261220240000 — the user: "有三种 Task 是需要长期追踪的": Image Ads, Video Ads,
// Social Media): a content is followed after its tasks are done. Its production stage, its advertising or publishing status
// and its tasks move on their own; the overall stage is read from the first two. Pure.

export type ContentKind = 'image' | 'video' | 'social'

/** What each kind is: its tab, its ID's letters, its stages in order (the last: production done) and its statuses
 * (as mkt_content_words has them). `idle`: the statuses before it is out. */
export const CONTENT_KINDS: Record<ContentKind, {
  label: string; emoji: string; code: string; stages: readonly string[]; statusLabel: string; statuses: readonly string[]; idle: readonly string[]; dayLabel: string
}> = {
  image: {
    label: 'Image Ads', emoji: '🖼️', code: 'IMG', statusLabel: 'Advertising Status', dayLabel: 'Launch Date',
    stages: ['Preparing', 'Assigned', 'Designing', 'Pending Review', 'Revision', 'Ready to Launch'],
    statuses: ['Not Launched', 'Creative Testing', 'Winning', 'Scaling', 'Fatigue', 'Failed'], idle: ['Not Launched'],
  },
  video: {
    label: 'Video Ads', emoji: '🎬', code: 'VID', statusLabel: 'Advertising Status', dayLabel: 'Launch Date',
    stages: ['Briefing', 'Script Brief Writing', 'Pending Brief Approval', 'Scriptwriting', 'Pending Script Approval', 'Pre-production',
      'Ready to Shoot', 'Shooting', 'Pending Editing Assignment', 'Editing', 'Pending Review', 'Revision', 'Ready to Launch'],
    statuses: ['Not Launched', 'Creative Testing', 'Winning', 'Scaling', 'Fatigue', 'Failed'], idle: ['Not Launched'],
  },
  social: {
    label: 'Social Media', emoji: '📱', code: 'SOC', statusLabel: 'Publishing Status', dayLabel: 'Publish Date',
    stages: ['Planning', 'Preparing', 'Ready for Production', 'In Production', 'Pending Review', 'Ready to Publish'],
    statuses: ['Not Scheduled', 'Ready to Publish', 'Scheduled', 'Published'], idle: ['Not Scheduled', 'Ready to Publish'],
  },
}
export const KINDS = Object.keys(CONTENT_KINDS) as ContentKind[]

export interface ContentTask { id: string; track: string; title: string; status: string; sub: string | null; /** Where it is: "3 of 7 · Edit"; '' when not said. */ at: string }
export interface Content {
  id: string
  code: string
  kind: ContentKind
  title: string
  sub: string | null
  campaign: string
  owner: string | null
  ownerName: string
  brief: string
  refs: string
  script: string
  stage: string
  status: string
  files: string
  day: string
  postLink: string
  /** When it was launched or published; '' while it is not. */
  liveAt: string
  made: string
  rev: number
  /** The viewer added it, or manages Marketing: theirs to delete. */
  mine: boolean
  tasks: ContentTask[]
}
export interface ContentBook {
  contents: Content[]
  subs: { id: string; name: string; emoji: string; closed?: true }[]
  people: { id: string; name: string }[]
  tasks: ContentTask[]
}
/** What a save sends. */
export type ContentDraft = Pick<Content, 'kind' | 'title' | 'sub' | 'campaign' | 'owner' | 'brief' | 'refs' | 'script' | 'stage' | 'status' | 'files' | 'day' | 'postLink'> & { tasks: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const objs = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const atWords = (t: Record<string, unknown>) => (typeof t.cur === 'number' && typeof t.stages === 'number' && t.stages > 0 && str(t.status) === 'active'
  ? [`${Math.min(t.cur + 1, t.stages)} of ${t.stages}`, str(t.stage)].filter(Boolean).join(' · ') : '')
const taskOf = (t: Record<string, unknown>): ContentTask => ({ id: str(t.id), track: str(t.track), title: str(t.title), status: str(t.status), sub: str(t.sub) || null, at: atWords(t) })
export const isKind = (v: unknown): v is ContentKind => v === 'image' || v === 'video' || v === 'social'

const codeOf = (kind: ContentKind, no: unknown) => `${CONTENT_KINDS[kind].code}-${String(no ?? '').padStart(4, '0')}`

/** A content on its task's page (mkt_task_contents). */
export interface TaskContent { id: string; code: string; title: string; overall: string; day: string; postLink: string }
export function taskContentsFromRow(v: unknown): TaskContent[] {
  return objs(v).flatMap(c => (str(c.id) && isKind(c.kind) ? [{
    id: str(c.id), code: codeOf(c.kind, c.no), title: str(c.title), overall: overallOf({ kind: c.kind, stage: str(c.stage), status: str(c.status) }),
    day: str(c.day).slice(0, 10), postLink: /^https?:\/\//i.test(str(c.postLink)) ? str(c.postLink) : '',
  }] : []))
}

/** The contents that are out, each by its link — Performance finds them among Meta's posts. `dayOf`: a moment's office day. */
export const contentPosts = (book: ContentBook, dayOf: (at: string) => string) => book.contents.filter(c => c.postLink).map(c => ({
  url: c.postLink, day: c.day || (c.liveAt ? dayOf(c.liveAt) : c.made), title: c.title, track: c.tasks[0]?.track ?? null, code: c.code,
  brand: book.subs.find(x => x.id === c.sub)?.name ?? '',
}))

/** mkt_contents_list(), as the page draws it. */
export function contentsFromRow(v: unknown): ContentBook {
  const o = isObj(v) ? v : {}
  return {
    contents: objs(o.contents).flatMap(c => (str(c.id) && isKind(c.kind) ? [{
      id: str(c.id), kind: c.kind, code: codeOf(c.kind, c.no), title: str(c.title),
      sub: str(c.sub) || null, campaign: str(c.campaign), owner: str(c.owner) || null, ownerName: str(c.ownerName), brief: str(c.brief),
      refs: str(c.refs), script: str(c.script), stage: str(c.stage), status: str(c.status), files: str(c.files), day: str(c.day).slice(0, 10),
      postLink: /^https?:\/\//i.test(str(c.postLink)) ? str(c.postLink) : '', liveAt: str(c.liveAt), made: str(c.made).slice(0, 10),
      rev: typeof c.rev === 'number' ? c.rev : 1, mine: c.mine === true, tasks: objs(c.tasks).map(taskOf),
    }] : [])),
    subs: objs(o.subs).filter(x => str(x.id)).map(x => ({ id: str(x.id), name: str(x.name), emoji: str(x.emoji) || '🏢', ...(x.closed === true ? { closed: true } : {}) })),
    people: objs(o.people).filter(x => str(x.id)).map(x => ({ id: str(x.id), name: str(x.name) })),
    tasks: objs(o.tasks).filter(x => str(x.id)).map(taskOf),
  }
}

export const draftOf = (c: Content): ContentDraft => ({
  kind: c.kind, title: c.title, sub: c.sub, campaign: c.campaign, owner: c.owner, brief: c.brief, refs: c.refs, script: c.script,
  stage: c.stage, status: c.status, files: c.files, day: c.day, postLink: c.postLink, tasks: c.tasks.map(t => t.id),
})
export const blankContent = (kind: ContentKind): ContentDraft => ({
  kind, title: '', sub: null, campaign: '', owner: null, brief: '', refs: '', script: '', stage: CONTENT_KINDS[kind].stages[0],
  status: CONTENT_KINDS[kind].statuses[0], files: '', day: '', postLink: '', tasks: [],
})

type Where = Pick<Content, 'kind' | 'stage' | 'status'>
/** Production is done: its last stage. */
export const isReady = (c: Where) => c.stage === CONTENT_KINDS[c.kind].stages[CONTENT_KINDS[c.kind].stages.length - 1]
/** The overall stage: production's until it is done; then Ready until it is out; then its status. */
export const overallOf = (c: Where): string => (!isReady(c) || CONTENT_KINDS[c.kind].idle.includes(c.status) ? c.stage : c.status)

export type Tone = 'progress' | 'draft' | 'done' | 'waiting' | 'red'
const TONES: Record<string, Tone> = {
  'Pending Review': 'waiting', 'Pending Brief Approval': 'waiting', 'Pending Script Approval': 'waiting', 'Pending Editing Assignment': 'waiting',
  Revision: 'red', Failed: 'red', Fatigue: 'waiting', 'Not Launched': 'draft', 'Not Scheduled': 'draft', Preparing: 'draft', Planning: 'draft', Briefing: 'draft',
  'Ready to Launch': 'done', 'Ready to Publish': 'done', Winning: 'done', Scaling: 'done', Published: 'done',
}
export const toneOf = (words: string): Tone => TONES[words] ?? 'progress'

/** The month a content counts in: its launch or publish day's, else the day it was added. */
export const monthOf = (c: Pick<Content, 'day' | 'made'>) => (c.day || c.made).slice(0, 7)

export interface ContentFilter { q: string; sub: string; campaign: string; month: string; owner: string }
export const NO_FILTER: ContentFilter = { q: '', sub: '', campaign: '', month: '', owner: '' }
export function findContents(list: readonly Content[], f: ContentFilter): Content[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(c => (!f.sub || c.sub === f.sub) && (!f.campaign || c.campaign.toLowerCase() === f.campaign.toLowerCase())
    && (!f.month || monthOf(c) === f.month) && (!f.owner || c.owner === f.owner)
    && words.every(w => `${c.code} ${c.title} ${c.campaign} ${c.ownerName}`.toLowerCase().includes(w)))
}

export interface ContentCounts { total: number; production: number; ready: number; overall: [string, number][] }
/** Contents counted, never tasks: every one once, by its overall stage — the stages in order, then the statuses. */
export function countContents(kind: ContentKind, list: readonly Content[]): ContentCounts {
  const k = CONTENT_KINDS[kind]
  const at = list.map(overallOf)
  const last = k.stages[k.stages.length - 1]
  const order = [...k.stages, ...k.statuses.filter(s => !k.idle.includes(s))]
  return {
    total: list.length,
    production: list.filter(c => !isReady(c)).length,
    ready: at.filter(x => x === last).length,
    overall: order.map((x): [string, number] => [x, at.filter(y => y === x).length]).filter(([, n]) => n > 0),
  }
}
