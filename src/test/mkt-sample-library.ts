import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The handoff's made-up Library (docs/design_handoff_marketing_view_v2/sample-data/library.json), answered as the database
// answers it — `mkt_lib_tree()`, `mkt_lib_list(ask)` — so a test reads it through the same parsers as the page, and the page
// drawn with it can be held against the handoff's pictures.

type Row = Record<string, unknown>
type SampleFile = [id: string, name: string, dir: string, by: string, day: string, ext: string, picture: string, kind: string, shape: number, uses: [string, string][]]
const BOOK = JSON.parse(readFileSync(join(process.cwd(), 'docs/design_handoff_marketing_view_v2/sample-data/library.json'), 'utf8')) as {
  dirs: [id: string, name: string, up?: string, hue?: number][]
  files: SampleFile[]
  reads: Record<string, [string?, string?]>
}

/** A made-up id in the shape the database's have: "f001" → f0010000-0000-4000-8000-000000000000. */
export const sampleId = (key: string) => {
  const hex = [...key].map(c => (/[0-9a-f]/.test(c) ? c : (c.charCodeAt(0) % 16).toString(16))).join('')
  return `${hex.slice(0, 8).padEnd(8, '0')}-0000-4000-8000-${hex.slice(8).padEnd(12, '0').slice(0, 12)}`
}

/** What the design knows of each company: its code, its colour, its background (and how far down it is held), its brand book. */
const FIRMS: Record<string, { code: string; dot: string; cover?: string; at?: number; book?: string; vision?: string; mission?: string }> = {
  n2990: { code: '2990', dot: 'rgb(238 108 53)', cover: 'f055', at: 72, book: 'f082' },
  carres: {
    code: 'CAR', dot: 'rgb(206 38 84)', cover: 'f078', at: 62, book: 'f085', vision: '搬新家，只需付首付和装修款；全屋家具和电器，每月 RM1,000 以内搞定。',
    mission: '家是放松的港湾，不该被现金流拖累。定期上门维护，让家一直干净、健康。',
  },
  dream: { code: 'DC', dot: 'rgb(178 142 28)', cover: 'f046', at: 10, book: 'f088' },
  hookka: { code: 'HK', dot: 'rgb(44 142 88)', cover: 'f108', at: 70, book: 'f090' },
  century: { code: 'HC', dot: 'rgb(44 104 196)', cover: 'f105', at: 60, book: 'f092' },
  conts: { code: 'CONTS', dot: 'rgb(132 84 196)', cover: 'f111', at: 55, book: 'f094' },
  lumen: { code: 'LUME', dot: 'rgb(20 142 152)' },
}
const TASKS: Record<string, [title: string, co: string, done?: 1]> = {
  'MKT-CAR-2612-003-D03': ['Image post 3/4', 'carres'], 'TSK-CAR-2612-014': ['CNY sofa subscription reels', 'carres'], 'MKT-CAR-2612-003-D05': ['Reels 1/2', 'carres'],
  'MKT-CAR-2612-003-D02': ['Image post 2/4', 'carres'], 'TSK-2990-2612-009': ['Outlet year-end clearance banner', 'n2990'], 'TSK-DC-2612-004': ['Before / after reno video', 'dream'],
  'TSK-HC-2612-018': ['Mattress fair lead ads', 'century'], 'TSK-HC-2612-021': ['Mid Valley fair booth backdrop', 'century'], 'TSK-HK-2612-006': ['Bed frame product photos', 'hookka'],
  'TSK-CONTS-2612-003': ['Host sign-up landing visuals', 'conts'], 'MKT-CAR-2612-003-D01': ['Image post 1/4', 'carres', 1], 'TSK-CAR-2612-011': ['Subscription price card refresh', 'carres', 1],
  'TSK-2990-2612-005': ['Google review QR standee', 'n2990', 1],
}
const USUAL: [string, number][] = [['Character', 340], ['Brand', 300], ['Product photos', 55], ['Ads & posters', 235], ['Video', 20], ['Storyboard', 195], ['Campaign', 150]]

const coId = (key: string) => `co-${FIRMS[key].code}`
const hue = (n: number) => `oklch(0.62 0.13 ${n})`
const dirs = BOOK.dirs.filter(d => d[2]).map(([id, name, up, h]) => ({ key: id, id: sampleId(id), name, up: up!, color: hue(h ?? 250) }))
const firmOf = (dir: string) => dir.split('.')[0]
const inside = (dir: string, of: string): boolean => dir === of || dirs.some(d => d.key === dir && inside(d.up, of))
const said = (dir: string): string => {
  const d = dirs.find(x => x.key === dir)
  return d ? `${said(d.up)} ${d.name}` : BOOK.dirs.find(x => x[0] === dir)?.[1] ?? ''
}
const KIND: Record<string, string> = { I: 'photo', logo: 'photo', V: 'video', link: 'link' }

const all = BOOK.files.map(([key, name, dir, by, day, ext, picture, look, shape, uses], n) => {
  const kind = KIND[look] ?? (ext === 'zip' ? 'zip' : 'paper')
  const mark = look === 'logo' && { n2990: '2990', carres: 'car', dream: 'dc', century: 'hc', conts: 'conts' }[firmOf(dir)]
  const drawn = picture || (mark ? `mark-${mark}.png~cut.webp` : '')
  const [see, words] = BOOK.reads[key] ?? []
  const reads: Row = kind === 'paper' ? { ...(words ? { text: words } : {}) } : { ...(see ? { shows: see } : {}), ...(words ? { words } : {}) }
  const need = { photo: 'shows', video: 'script', link: 'inside', zip: 'inside', paper: 'text' }[kind]!
  return {
    key, dir, gone: false,
    row: {
      id: sampleId(key), folder: dirs.find(d => d.key === dir)!.id, name, kind, path: kind === 'link' ? null : `library/${sampleId(key)}/${picture && kind === 'photo' ? picture : `${name.replace(/[^\w]+/g, '-')}.${ext}`}`,
      url: kind === 'link' ? 'https://drive.google.com/drive/folders/sample' : null, preview: drawn ? `library/${sampleId(key)}/${drawn}` : null, look: drawn ? `library/${sampleId(key)}/${drawn}` : null,
      shape, size: 180_000 + n * 1000, mime: '', by, at: `${day}T${String(10 + Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00+08:00`, known: !!reads[need], asked: true, gone: null,
      uses: uses.filter(u => u[0] === 'task').map(([, t]) => ({ id: t, track: t, title: TASKS[t]?.[0] ?? t, open: !TASKS[t]?.[2] })),
    } as Row & { id: string; name: string; at: string; kind: string; by: string; folder: string; known: boolean },
    reads,
  }
})
type One = (typeof all)[number]
const newest = (a: One, b: One) => b.row.at.localeCompare(a.row.at) || a.key.localeCompare(b.key)
const face = ({ row }: One) => ({ id: row.id, kind: row.kind, preview: row.preview, path: row.path, at: row.at, shape: row.shape })

/** `gone`: some of them deleted, by the keys the handoff has for them ("f057"). */
export function sampleLibTree({ gone = [] }: { gone?: readonly string[] } = {}): Row {
  const live = all.filter(f => !gone.includes(f.key))
  return {
    today: '2026-12-24',
    subs: Object.entries(FIRMS).map(([key, b]) => {
      const cover = live.find(f => f.key === b.cover)
      const book = live.find(f => f.key === b.book)
      return {
        id: coId(key), code: b.code, name: BOOK.dirs.find(d => d[0] === key)![1], dot: b.dot, client: key === 'lumen', logo: null, wide: null, vision: b.vision ?? '', mission: b.mission ?? '',
        cover: cover ? { file: cover.row.id, path: cover.row.look, at: b.at } : null, book: book?.row ?? null, empty: key === 'lumen',
      }
    }),
    folders: dirs.map(d => {
      const own = live.filter(f => f.dir === d.key).sort(newest)
      const up = dirs.find(x => x.key === d.up)
      return {
        id: d.id, sub: coId(firmOf(d.key)), parent: up?.id ?? null, name: d.name, color: up?.color ?? d.color, tasks: false, n: own.length, last: own[0]?.row.at ?? null,
        faces: [...own].sort((a, b) => Number(!a.row.preview) - Number(!b.row.preview) || newest(a, b)).slice(0, 3).map(face),
      }
    }),
    usual: USUAL.map(([name, h]) => ({ name, color: hue(h) })),
    bin: gone.reduce<Record<string, number>>((n, key) => {
      const co = coId(firmOf(all.find(f => f.key === key)!.dir))
      return { ...n, [co]: (n[co] ?? 0) + 1 }
    }, {}),
    shares: [],
    tasks: Object.entries(TASKS).filter(([, t]) => !t[2]).map(([track, [title, co]]) => ({ id: track, track, title, sub: coId(co) })),
  }
}

interface Ask { in?: string; folder?: string; sub?: string; q?: string; kinds?: string[]; sort?: string; down?: boolean; from?: number; take?: number; ids?: string[]; full?: boolean }
export function sampleLibList(ask: Ask, { gone = [] }: { gone?: readonly string[] } = {}): Row {
  const live = all.filter(f => !gone.includes(f.key))
  const firm = Object.keys(FIRMS).find(k => coId(k) === ask.sub)
  const at = dirs.find(d => d.id === ask.folder)?.key
  const rows = (list: One[], full = false) => list.map(f => ({ ...f.row, ...(gone.includes(f.key) ? { gone: '2026-12-20T10:00:00+08:00' } : {}), ...(full ? { reads: f.reads } : {}) }))
  if (ask.in === 'ids') return { total: ask.ids?.length ?? 0, others: 0, files: rows(all.filter(f => ask.ids?.includes(f.row.id)), true) }
  if (ask.in === 'bin') {
    const list = all.filter(f => gone.includes(f.key) && (!firm || firmOf(f.dir) === firm))
    return { total: list.length, others: 0, files: rows(list), folders: [] }
  }
  const words = (ask.q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  const hit = live.filter(f => {
    const text = `${f.row.name} ${said(f.dir)} ${f.row.kind} ${f.row.path ?? ''} ${Object.values(f.reads).join(' ')}`.toLowerCase()
    return (!ask.kinds || ask.kinds.includes(f.row.kind)) && (!at || (ask.in === 'folder' ? f.dir === at : inside(f.dir, at))) && (ask.in === 'find' || !firm || firmOf(f.dir) === firm)
      && (ask.in !== 'missing' || !f.row.known) && words.every(w => text.includes(w))
  })
  const mine = hit.filter(f => !firm || firmOf(f.dir) === firm)
  const v = (f: One) => (ask.sort === 'name' ? f.row.name.toLowerCase() : ask.sort === 'kind' ? (f.row.kind === 'paper' || f.row.kind === 'zip' ? String(f.row.path).split('.').pop()! : f.row.kind) : ask.sort === 'by' ? f.row.by : f.row.at)
  const way = ask.down === false ? 1 : -1
  mine.sort((a, b) => (v(a) < v(b) ? -way : v(a) > v(b) ? way : 0) || newest(a, b))
  const from = ask.from ?? 0
  return { total: mine.length, others: hit.length - mine.length, files: rows(mine.slice(from, from + (ask.take ?? 200)), ask.full) }
}
