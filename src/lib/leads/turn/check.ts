// Lead View › AI Agent, one message answered (2027-01-02, PR 4 of its plan): what code checks in a reply before it goes out. The AI is told
// these too, and is not trusted to keep them: a reply that breaks one is written again once, then the chat goes to a person. Pure.
//
// What can be checked whole is (a price, a file, a name); what is said in words is caught where the words are the usual ones, in English,
// Chinese and Malay. What slips through is the exam's to find (PR 6), and is then added here.

import { fold } from '@/lib/marketing/stories'
import type { FixedAnswer } from '../agent'
import { LEVELS, type Catalogue, type Product } from '../lookups/catalogue'
import type { Answer, Media, ToolId } from '../lookups/list'
import { KIND_NAME, wordsOf } from '../lookups/tools'
import type { SeenTurn } from './see'
import { SHOWS, whyHanded, type CheckId, type Hand } from './why'
import { customerWords, lastWords, mustHand } from './words'

/** One look-up of this turn: what was asked, and what it answered. */
export interface Look { tool: ToolId; input: Record<string, unknown>; answer: Answer }
/** What the AI hands in. */
export interface Reply { reply: string; buttons: string[]; media: string[]; handoff: Hand | null; note: string; used: string[]; missing: Gap[] }
/** Something the customer wanted to know that the system does not have. */
export interface Gap { what: string; about: string }
export interface Against { cat: Catalogue; looks: Look[]; answers: FixedAnswer[]; turns: SeenTurn[]; internalName: string; /** What the ad they came from sells, where somebody said. */ adKind?: string }

/** `why`: told to the AI, and shown to whoever opens “Why this reply”. */
export interface Fault { check: CheckId; why: string }
/** A figure in the reply, and the line it stands on. */
export interface Traced { rm: number; from: string }

// ── Products by name ─────────────────────────────────────────────────────────

/** Half of a name, and a word anybody might use. */
const COMMON = new Set(['dining', 'table', 'chair', 'back', 'cushion', 'sofa', 'pillow', 'long', 'square', 'sand', 'rest', 'memory', 'essential', 'cool', 'cooling', 'carres', 'waterproof', 'mattress', 'relax', 'happi', 'sleep', 'firm', 'soft', 'model', 'single', 'queen', 'king'])
interface Named { at: number; end: number; products: Product[] }
const plain = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const aliasesOf = (p: Product) => {
  const first = p.name.split(/[\s-]+/)[0].toLowerCase()
  return [p.name, ...(p.code && /^[a-z0-9]{4,}$/i.test(p.code) ? [p.code] : []), ...(first.length >= 4 && first !== p.name.toLowerCase() && !COMMON.has(first) && !/2990/.test(first) ? [first] : [])]
}
/** The products a text names, and where. The longest name wins at a place: “AKKA-FIRM” is that one, “Akka” is both of them. */
export function namedIn(products: readonly Product[], text: string): Named[] {
  const by = new Map<string, Product[]>(), whole = new Set(products.flatMap(p => [p.name.toLowerCase(), ...(p.code ? [p.code.toLowerCase()] : [])]))
  for (const p of products) for (const a of aliasesOf(p)) {
    const k = a.toLowerCase()
    // The start of one's name that is all of another's is the other.
    if (!whole.has(k) || k === p.name.toLowerCase() || k === p.code?.toLowerCase()) by.set(k, [...(by.get(k) ?? []), p])
  }
  const found: Named[] = []
  for (const [alias, of] of by) {
    if (alias.length < 4 || (COMMON.has(alias) && !/\d/.test(alias))) continue
    const re = new RegExp(`(?<![A-Za-z0-9])${alias.split(/[\s-]+/).map(plain).join('[\\s-]?')}(?![A-Za-z0-9])`, 'gi')
    for (const m of text.matchAll(re)) found.push({ at: m.index, end: m.index + m[0].length, products: of })
  }
  return found.filter(a => !found.some(b => b !== a && b.at <= a.at && b.end >= a.end && b.end - b.at > a.end - a.at)).sort((a, b) => a.at - b.at)
}

// ── Money ────────────────────────────────────────────────────────────────────

/**
 * A price the look-ups gave: what it is for, as far as its line says. `least`: nothing on its line costs less, so it may be said without its
 * fabric. `offer`: a price only with something else bought.
 */
interface Priced { rm: number; products: Product[]; from: string; sizes: string; sofa: string; fabric: string; least: boolean; offer: boolean }
const RM = /\bRM\s?([\d,]+(?:\.\d+)?)/gi
const valueOf = (s: string) => Number(s.replace(/,/g, ''))

function pricedIn(cat: Catalogue, l: Look): Priced[] {
  const out: Priced[] = [], sheet = l.answer.is === 'found' && l.tool === 'get_product' ? namedIn(cat.products, l.answer.parts[0]?.title ?? '')[0]?.products ?? [] : []
  const of = (words: string) => { const n = [...new Set(namedIn(cat.products, words).flatMap(x => x.products))]; return n.length ? n : sheet }
  const offer = l.tool === 'get_promotions', madeOf = (x: string) => [...LEVELS].sort((a, b) => b.made.length - a.made.length).find(v => x.includes(v.made))?.made ?? ''
  const groups = new Map(l.answer.parts.flatMap(p => (p.lines ?? []).flatMap(x => { const m = /^([A-Z]): (.+)$/.exec(x); return m ? [[m[1], m[2]] as const] : [] })))
  for (const p of l.answer.parts) {
    for (const x of p.lines ?? []) {
      // “…, from RM1,000 (1-seater, seat 24″, ordinary fabric)” says what it is for; a fabric's own line says what that fabric adds.
      const whole = !/^[A-Z]: /.test(x)
      for (const m of x.matchAll(RM)) out.push({ rm: valueOf(m[1]), products: of(x), from: `${p.title}: ${x}`, sizes: /″/.test(x) ? x : '', sofa: whole && /seater|L-shape|Corner sofa/.test(x) ? x : '', fabric: whole ? madeOf(x) : '', least: true, offer })
    }
    const t = p.table
    if (!t) continue
    for (const r of t.rows) {
      const lead = t.rm === undefined ? r : r.slice(0, t.rm), at = (name: RegExp) => r[t.head.findIndex(h => name.test(h))] ?? ''
      const sofa = at(/^(Sofa|Piece|Product)$/), one = { products: of(r.join(' ')), sizes: at(/^(Seat size|Size)$/) || (/″|queen|king|single/i.test(at(/^For$/)) ? at(/^For$/) : ''), made: madeOf(at(/^For$/)), sofa: `${/^Product$/.test(t.head[0]) ? '' : sofa} ${at(/^Pieces$/)} ${at(/^For$/)}`.trim() }
      if (t.rm === undefined) { for (const c of r) for (const m of c.matchAll(RM)) out.push({ ...one, rm: valueOf(m[1]), from: lead.join(', '), fabric: one.made, least: true, offer }) } else {
        const cost = r.slice(t.rm).map(valueOf), least = Math.min(...cost.filter(x => x > 0))
        cost.forEach((_, i) => {
          const head = t.head[t.rm! + i], rm = cost[i]
          if (Number.isFinite(rm) && rm > 0) out.push({ ...one, rm, from: [...(sheet.length === 1 ? [sheet[0].name] : []), ...lead, groups.get(head)?.split(' with a fabric add-on')[0].split(':')[0] ?? (head === 'Price' ? '' : head)].filter(Boolean).join(', '), fabric: groups.get(head) ?? LEVELS.find(x => x.name === head)?.made ?? '', least: rm === least, offer })
        })
      }
    }
  }
  return out
}

interface Figure { value: number; at: number; end: number; text: string }
const BUDGET = /budget|within|under\b|below|up to|around|less than|max(imum)?\b|以内|以內|以下|之内|之內|预算|預算|不超过|不超過|左右|bajet|bawah|sekitar|tak lebih/i
/** Every sum of money in a text. “3.9k” is 3,900: it is a price all the same. */
export function moneyIn(text: string): Figure[] {
  const out: Figure[] = []
  for (const m of text.matchAll(/(?:(RM|MYR|马币|馬幣|令吉|零吉)\s*)?(\d[\d,]*(?:\.\d+)?)(\s*(?:k\b|千|万|萬))?(\s*(?:RM\b|MYR\b|ringgit|令吉|零吉|马币|馬幣|块|塊|元))?/gi)) {
    const [all, before, n, many, after] = m
    if (!before && !after && !many && !/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n)) continue
    if (many && !before && !after && !/k/i.test(many)) continue
    const x = valueOf(n.replace(/,$/, '')) * (!many ? 1 : /万|萬/.test(many) ? 10_000 : 1000)
    if (Number.isFinite(x)) out.push({ value: x, at: m.index, end: m.index + all.length, text: all.trim() })
  }
  return out
}

/** “RM1,890 in half leather” is no 90 inches. */
const INCH = /(?<![\d,.])(\d{2}(?:\.\d+)?)\s*(?:″|"|”|“|''|’’|-?\s?inch(?:es)?\b|\bin\b(?!\s+(?:the|our|a|your)\b)|英寸|寸|吋|inci\b)/gi
const inches = (s: string) => [...s.matchAll(INCH)].map(m => parseFloat(m[1]))
const beds = (s: string) => {
  const t = s.toLowerCase().replace(/超级单人|超級單人|超单|超單/g, ' super single ').replace(/单人|單人/g, ' single ').replace(/皇后/g, ' queen ').replace(/国王|國王/g, ' king ')
  const big = [...t.matchAll(/super\s+(king|single)/g)].map(m => `super ${m[1]}`), rest = t.replace(/super\s+(king|single)/g, ' ')
  return [...big, ...[...rest.matchAll(/\b(king|queen|single)\b/g)].map(m => m[1])]
}
const COUNT: Record<string, string> = { one: '1', two: '2', three: '3', four: '4', five: '5', satu: '1', dua: '2', tiga: '3', 一: '1', 二: '2', 两: '2', 兩: '2', 三: '3', 四: '4', 五: '5', 单: '1', 單: '1', 双: '2', 雙: '2' }
/** What a text says of a sofa: for how many, which shape, whether it moves. And of its covering. “A TV corner” is no corner sofa. */
const seats = (s: string) => [...s.matchAll(/((?<!\d)\d(?!\d)|\b(?:one|two|three|four|five|satu|dua|tiga)\b|[一二两兩三四五]|[单單双雙](?=人[座位沙]))\s*-?\s*(?:seater|seats\b|people\b|pax\b|人座|人位|人坐|人(?=的?(?:沙[发發]|[转轉]角|L|[贵貴]妃))|(?:个|個)人|座位(?!\s*(?:尺|size))|座(?![位椅垫墊深高宽寬])|tempat duduk|orang\b)|\b(?:seats|for)\s+(\d)\b(?!\s*(?:x|%|inch|in\b|cm|″|"|year|month|week|day|night|unit))/gi)].map(m => m[1] ?? m[2]).map(x => COUNT[x.toLowerCase()] ?? x)
/** Said by its pieces: “2A + L”. */
const PIECES = /\b\d\s?(?:NA|A|B|S)(?:\(P\))?\s*\+|\+\s*(?:\d|L\b|CNR)/
const shapes = (s: string) => [...(/\bL[\s-]?shaped?\b|L\s?型|L\s?形|贵妃|貴妃|\bchaise\b|bentuk\s+L/i.test(s) ? ['L'] : []), ...(/\bcorner[\s-]+(?:sofa|one|unit|set|piece|layout|type|design|model|version|shape)s?\b|\b(?:sofa|l[\s-]?shaped?)\s+corner\b|转角|轉角|\bsofa\s+sudut\b/i.test(s) ? ['corner'] : [])]
const MOVES = /reclin|\bpower\b|electric|电动|電動|可以躺|能躺|躺椅|机械|機械|elektrik/i
const covers = (s: string) => [...(/leather|皮(?!肤|膚)|\bkulit\b/i.test(s) ? ['leather'] : []), ...(/\bfabric\b|布|\bkain\b/i.test(s) ? ['cloth'] : [])]
const hides = (s: string) => [...(/\bhalf\b|半皮|半厚皮|厚的?半皮|separa/i.test(s) ? ['half'] : []), ...(/\bfull\b|全皮|全厚皮|厚的?全皮|penuh/i.test(s) ? ['full'] : [])]
const THICK = /thick|厚|tebal/i
const seatsOf = (label: string) => [...label.matchAll(/(\d)-seater|for (\d)\b/g)].map(m => m[1] ?? m[2])

/**
 * What is said of a figure: near it, in its clause; `wide`, its whole sentence and a next one that goes on about it (“That is the one for 3, in
 * fabric”); in the message at all; `before`, all that came before it; and by the customer who asked.
 */
interface Around { near: string; wide: string; message: string; before: string; asked: string }
const each = <T>(l: T[]) => [...new Set(l)]
/** The nearest words that say something of it. Further off, only where they say one thing: of two nobody can tell which is meant. */
function saidOf<T>(w: Around, read: (s: string) => T[], message = true): T[] {
  const near = each(read(w.near))
  if (near.length) return near
  for (const s of message ? [w.wide, w.message] : [w.wide]) { const l = each(read(s)); if (l.length) return l.length === 1 ? l : [] }
  return each(read(w.asked))
}
/** Where the sofa is spoken of, the nearest first: its seats and its shape are read in one place, since a “3-seater” beside a price is no L-shape named elsewhere. */
function sofaSaid(w: Around): { n: string[]; shape: string[]; sure: boolean } | null {
  for (const s of [w.near, w.wide, w.message, w.asked]) {
    const n = each(seats(s)), shape = each(shapes(s))
    if (n.length || shape.length || PIECES.test(s)) return { n, shape, sure: s === w.near || (n.length < 2 && shape.length < 2) }
  }
  return null
}
/** What the words say of a figure that its line does not; null where they agree. `far`: how much of the line did agree before that. */
function quarrel(cat: Catalogue, p: Priced, w: Around): { far: number; why: string } | null {
  const size = saidOf(w, inches), its = inches(p.sizes), sofa = p.sofa.trim(), all = `${w.message}\n${w.asked}`
  if (size.length && its.length && !size.some(x => its.includes(x))) return { far: 1, why: `it is the price of ${p.sizes.trim()}, not ${size[0]}″` }
  const bed = saidOf(w, beds), bedIs = beds(p.sizes)
  if (bed.length && bedIs.length && !bed.some(x => bedIs.includes(x))) return { far: 1, why: `it is the price of ${p.sizes.trim()}, not ${bed[0]}` }
  const nIs = seatsOf(sofa), shapeIs = shapes(sofa)
  if (nIs.length) {
    const said = sofaSaid(w)
    if (!said) return { far: 3, why: `it is the price of the ${sofa}: say which sofa it is for` }
    if (said.sure && said.n.length && !said.n.some(x => nIs.includes(x))) return { far: 2, why: `it is the price of the ${sofa}` }
    if (said.sure && said.shape.length && !said.shape.some(x => shapeIs.includes(x))) return { far: 2, why: `it is the price of the ${sofa}` }
    // “3-seater” is a straight one that stands still: a chaise, a corner or a seat that moves has to be said.
    const more = [...shapeIs.filter(x => !shapes(all).includes(x)).map(x => (x === 'L' ? 'an L-shape' : 'a corner sofa')), ...(MOVES.test(sofa) && !MOVES.test(all) ? ['one with seats that move'] : [])]
    if (more.length && !PIECES.test(all)) return { far: 3, why: `it is the price of the ${sofa}: say that it is ${more[0]}` }
  }
  if (p.offer && !WITH_IT.test(w.before + w.near)) return { far: 3, why: 'it is the price only with something else bought: say what has to be bought' }
  if (!p.fabric) return null
  const made = p.fabric.split(' with a fabric add-on')[0].split(': ')[0].replace(/^Price \d, /, ''), leather = /leather/i.test(made), cover = saidOf(w, covers, false), hide = saidOf(w, hides, false)
  if (cover.length === 1 && (cover[0] === 'leather') !== leather) return { far: 4, why: `it is the price in ${made}, not in ${leather ? 'fabric' : 'leather'}` }
  if (leather && hide.length === 1 && !made.startsWith(hide[0])) return { far: 4, why: `it is the price in ${made}, not in ${hide[0]} leather` }
  if (leather && THICK.test(made) && !THICK.test(all)) return { far: 5, why: `it is the price in ${made}: say that it is the thick one` }
  const series = each([...cat.fabrics.values()].map(f => f.series)).filter(s => s.length > 3), its2 = p.fabric.toLowerCase(), names = (s: string) => series.filter(x => new RegExp(`(?<![A-Za-z])${plain(x)}(?![A-Za-z])`, 'i').test(s))
  const near = names(w.near), grouped = /: /.test(p.fabric)
  if (grouped && near.length && !near.some(x => its2.includes(x.toLowerCase()))) return { far: 4, why: `it is not the price in ${near[0]}` }
  if (p.least) return null
  // Not the least it costs: the customer has to be told what it is that price in.
  const told = leather ? covers(all).includes('leather') : names(all).some(x => its2.includes(x.toLowerCase())) || (/ordinary/i.test(p.fabric) && !/add-on/i.test(p.fabric) && /ordinary|normal|standard|普通|biasa/i.test(all)) || (/add-on/i.test(p.fabric) && /add[\s-]?on|extra|加(钱|錢|价|價)|tambah/i.test(all))
  return told ? null : { far: 5, why: `it is the price in ${made}${grouped ? ` (${p.fabric.split(': ').pop()})` : ''}: say so, or say the least it costs` }
}
const WITH_IT = /\b(buy|buying|bought|with|when\s+you|purchase|promo\w*|pwp|together|beli|dengan|bersama|sekali)\b|买|買|跟|搭|配|一起|加购|加購|优惠|優惠|促销|促銷/i
/** The next sentence goes on about the figure of the one before. */
const GOES_ON = /^[\s\p{Extended_Pictographic}～~]*(?:(?:that|this)\s+one\b|(?:that'?s|that\s+is|this\s+is|it'?s|it\s+is|both|all\s+(?:of\s+them|two|three)|these\s+are|those\s+are)\b(?!\s+(?:also|available|custom|possible|not\b))|这是|這是|都是|这个是|這個是|(?:ini|itu|kedua-dua|dua-dua|semua(?:nya)?)\b)/iu

function pricesOf(reply: string, text: string, a: Against): { faults: Fault[]; traced: Traced[] } {
  const faults: Fault[] = [], traced: Traced[] = [], figures = moneyIn(text), named = namedIn(a.cat.products, text)
  const known = a.looks.flatMap(l => pricedIn(a.cat, l)), fixed = a.answers.flatMap(x => moneyIn(x.answer).map(f => ({ rm: f.value, from: `Fixed answer: ${x.question}` })))
  const asked = customerWords(a.turns).flatMap(t => [...moneyIn(t), ...[...t.matchAll(/\d[\d,]{2,}/g)].map(m => ({ value: valueOf(m[0]) }))].map(f => f.value))
  const bad = (why: string) => faults.push({ check: 'price', why }), last = namedIn(a.cat.products, lastWords(a.turns)), asks = last.length === 1 ? last[0].products : undefined
  figures.forEach((f, i) => {
    const stop = (from: number, to: number) => text.slice(from, to)
    const left = stop(figures[i - 1]?.end ?? 0, f.at).split(/[.!?。！？\n](?!\d)/).pop() ?? '', rest = stop(f.end, figures[i + 1]?.at ?? text.length).split(/[.!?。！？\n](?!\d)/)[0] ?? ''
    // After it, only what hangs on it: what stands in brackets, or up to the next pause.
    const start = f.at - (text.slice(0, f.at).split(/[.!?。！？\n](?!\d)/).pop() ?? '').length, tail = text.slice(f.end).split(/[.!?。！？\n](?!\d)/)[0] ?? ''
    const next = text.slice(f.end + tail.length + 1).split(/(?<=[.!?。！？\n])(?!\d)/)[0] ?? ''
    const right = /^\s*[（(][^)）]*[)）]/.exec(rest)?.[0] ?? rest.split(/[,，;；、]|\p{Extended_Pictographic}|\b(?:or|and|atau|dan)\b|或|和|还有|還有/u)[0]
    if (asked.includes(f.value) && BUDGET.test(left + rest)) return
    const same = known.filter(p => p.rm === f.value)
    if (!same.length) {
      const own = fixed.find(x => x.rm === f.value)
      if (own) { traced.push({ rm: f.value, from: own.from }); return }
      bad(`${f.text} is in none of this turn’s look-ups or the fixed answers`)
      return
    }
    // Whose it is said to be: the product named last before it in its sentence, else the next after it there, else the last one named at all.
    const earlier = named.filter(n => n.end <= f.at)
    const before = earlier.filter(n => n.at >= start).at(-1), after = named.find(n => n.at >= f.end && n.at < f.end + rest.length), whose = (before ?? after ?? earlier.at(-1))?.products ?? (named.length ? undefined : asks)
    // “…, mattresses from RM2,890 (Anggn, firm or soft)”: a name in brackets right after it is as good.
    const held = /^\s*[（(][^)）]*[)）]/.exec(rest)?.[0].length ?? 0, beside = named.filter(n => n.at >= f.end && n.end <= f.end + held).flatMap(n => n.products)
    const of = (who: readonly Product[] | undefined) => (who ? same.filter(p => !p.products.length || p.products.some(x => who.includes(x))) : same)
    const its = of(whose).length || !beside.length ? of(whose) : of(beside)
    if (!its.length) { bad(`${f.text} is the price of ${same[0].products[0]?.name ?? 'another product'}, not ${whose![0].name}`); return }
    const why = its.map(p => quarrel(a.cat, p, { near: `${left} ${right}`, wide: `${text.slice(start, f.at)} ${tail} ${GOES_ON.test(next) && !moneyIn(next).length ? next : ''}`, message: reply, before: text.slice(0, f.at), asked: lastWords(a.turns) })), fits = its.find((_, n) => !why[n]), nearest = why.reduce((x, y) => ((y?.far ?? 0) > (x?.far ?? 0) ? y : x), why[0])
    if (!fits) { const own = fixed.find(x => x.rm === f.value); if (own) traced.push({ rm: f.value, from: own.from }); else bad(`${f.text}: ${nearest?.why}`); return }
    traced.push({ rm: f.value, from: fits.from })
  })
  if (/[一二两兩三四五六七八九十百千万萬]{2,}\s*(多|来|來)?\s*(块|塊|令吉|零吉|马币|馬幣|元)|\d\s*[百千万萬](?![克米])/.test(text)) bad('a price is written in words: write it in digits, as RM1,234')
  return { faults, traced }
}

// ── Everything else with a number or an address in it ────────────────────────

const UNITS: ReadonlyArray<[string, RegExp]> = [
  ['year', /^\s*-?\s*(years?|yrs?|年|tahun)/i], ['month', /^\s*-?\s*(months?|mths?|个月|個月|bulan)/i], ['week', /^\s*-?\s*(weeks?|星期|个星期|個星期|周|週|礼拜|禮拜|minggu)/i], ['day', /^\s*-?\s*(days?|天|日内|日內|hari)/i],
  ['night', /^\s*-?\s*(nights?|晚(?!上)|(?<=\d{2,}\s*)malam)/i], ['hour', /^\s*-?\s*(hours?|hrs?|小时|小時|jam\b)/i], ['minute', /^\s*-?\s*(minutes?|mins?|分钟|分鐘|minit)/i], ['percent', /^\s*(%|percent|巴仙|peratus)/i],
]
/** “2027 年 2 月” is a date, no number of years. */
const spansIn = (s: string) => [...s.matchAll(/\d+(?:\.\d+)?/g)].flatMap(m => { const u = UNITS.find(([, re]) => re.test(s.slice(m.index + m[0].length, m.index + m[0].length + 12))); return u && !(u[0] === 'year' && Number(m[0]) > 1900) ? [`${Number(m[0])} ${u[0]}`] : [] })

const ZH: Record<string, number> = { 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 十一: 11, 十二: 12 }
/**
 * “十五年”, “一百晚” as 15 and 100: one figure, however either side wrote it. Not 百年好合, nor the year 二零二七. Under `least` a word is left
 * as it is: “一年四季” counts nothing.
 */
const inDigits = (s: string, least: number) => s.replace(/(?<![零〇一二两兩三四五六七八九十百])[一二两兩三四五六七八九十][一二两兩三四五六七八九十百]*(?=\s*(?:年|个月|個月|[个個]?星期|[周週](?!年)|天|日[内內]|晚(?!上)|[个個]?小[时時]|分[钟鐘]))/g, m => {
  let sum = 0, one = 0
  for (const c of m) { if (c === '十' || c === '百') { sum += (one || 1) * (c === '十' ? 10 : 100); one = 0 } else one = ZH[c] }
  return sum + one < least ? m : String(sum + one)
})
/** Clock times, in minutes of the day; `half`: morning or evening was not said. `all`: also what may be something else, as a customer's "三点". */
function timesIn(s: string, all = false): Array<{ min: number; half: boolean; text: string }> {
  const out: Array<{ min: number; half: boolean; text: string }> = []
  const put = (h: number, m: number, pm: boolean | null, text: string) => { if (h <= 24 && m < 60) out.push({ min: ((pm === null ? h : (h % 12) + (pm ? 12 : 0)) * 60 + m) % 1440, half: pm === null && h <= 12, text }) }
  // Not inside a longer number: “100 malam” is a hundred nights.
  for (const m of s.matchAll(/(?<!\d)(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\b|p\.?m\b|pagi|tengah\s?hari|petang|malam)/gi)) put(Number(m[1]), Number(m[2] ?? 0), !/^(a|pagi)/i.test(m[3]), m[0])
  // “11–9pm”: the first of the two has no half of its own.
  for (const m of s.matchAll(/(\d{1,2})\s*(?:-|–|—|to|until|till|至|到)\s*\d{1,2}(?:[:.]\d{2})?\s*(?:a\.?m\b|p\.?m\b)/gi)) put(Number(m[1]), 0, null, m[0])
  for (const m of s.matchAll(/(?<![\d:.])([01]?\d|2[0-4]):([0-5]\d)(?!\s*(?:am|pm|a\.m|p\.m|pagi|petang|malam)|\d|:)/gi)) put(Number(m[1]), Number(m[2]), null, m[0])
  for (const m of s.matchAll(/(凌晨|早上|上午|中午|下午|傍晚|晚上)?\s*(\d{1,2}|十[一二]?|[一二两兩三四五六七八九])\s*(?:点|點)(?:钟|鐘)?\s*(半|(\d{1,2})\s*分)?/g)) {
    // “便宜一点”, “这两点”: a little, two points. In what we say, no time; a customer who says “三点” may mean one.
    if ((all ? /^一$/ : /^[一二两兩三]$/).test(m[2]) && !m[1] && !/(钟|鐘|半|分)/.test(m[0])) continue
    put(ZH[m[2]] ?? Number(m[2]), m[3] === '半' ? 30 : Number(m[4] ?? 0), m[1] ? !/凌晨|早上|上午/.test(m[1]) : null, m[0])
  }
  return out
}
const sameTime = (a: { min: number; half: boolean }, b: { min: number; half: boolean }) => a.min === b.min || ((a.half || b.half) && a.min % 720 === b.min % 720)
const STREET = /\b(?:jalan|jln|lorong|lrg|lebuh(?:raya)?|persiaran|taman|lot|unit|no(?!\.?\s*\d+(?:\.\d+)?\s*(?:%|percent)))\b\.?\s*[\w/-]+(?:[ ,]+[\w/-]+){0,3}/gi
const LINK = /\b(?:https?:\/\/|www\.)[^\s)，。]+|\b[a-z0-9-]+\.(?:com|my|app|net|gl|ly)(?:\/[^\s)，。]*)?/gi

/** What makes the number before it a measure. */
const MEASURE = /^\s*-?\s*(?:″|"|”|inch|英寸|寸|吋|inci\b|cm\b|厘米|公分|mm\b|m\b|met(?:re|er)s?\b|米|ft\b|feet|foot\b|尺|呎|kaki\b|kg\b|公斤)/i
/** “W 210 × D 95 × H 100 cm”: the unit at the end is every figure's. */
const ROW = /(?:[WDHL]\s*)?\d+(?:\.\d+)?(?:\s*[x×*]\s*(?:[WDHL]\s*)?\d+(?:\.\d+)?)+(?=\s*(cm|mm|inch|″|"|m|ft)(?![a-z]))/gi
const unitEach = (s: string) => s.replace(ROW, (m, unit: string) => m.replace(/\d+(?:\.\d+)?(?=\s*[x×*])/g, n => `${n} ${unit}`))
const measured = (t: string) => { const s = unitEach(t); return [...s.matchAll(/\d+(?:\.\d+)?/g)].filter(m => MEASURE.test(s.slice(m.index + m[0].length, m.index + m[0].length + 9))).map(m => String(Number(m[0]))) }

function factsOf(text: string, a: Against): Fault[] {
  const faults: Fault[] = [], bad = (why: string) => faults.push({ check: 'facts', why })
  const sheets = [...a.looks.map(l => wordsOf(l.answer)), ...a.answers.map(x => x.answer)].join('\n'), heard = customerWords(a.turns).join('\n')
  const times = [...timesIn(sheets), ...timesIn(heard, true)]
  for (const t of timesIn(text)) if (!times.some(x => sameTime(x, t))) bad(`“${t.text.trim()}” is not a time in the showroom’s hours as looked up`)
  const counted = `${inDigits(sheets, 1)}\n${inDigits(heard, 1)}`, spans = new Set(spansIn(counted))
  for (const s of spansIn(inDigits(text, 3))) if (!spans.has(s)) bad(`“${s}” is in no look-up and no fixed answer`)
  // A measure of any size, and any other number of three digits or more: a code, a postcode, a width.
  const bare = text.replace(LINK, ' ').replace(new RegExp(`(?<![A-Za-z0-9])${plain(a.cat.brand.name.replace(/[’']?s$/i, ''))}(?![0-9])`, 'gi'), ' '), money = moneyIn(bare), digits = (s: string) => new Set([...s.matchAll(/\d+(?:\.\d+)?/g)].map(m => String(Number(m[0]))))
  // A measure stands there as one, or the customer said it: “12 ft” is not known from “12 months”.
  const known = digits(counted.replace(/(\d),(?=\d{3})/g, '$1')), sizes = new Set([...measured(sheets), ...digits(heard)])
  for (const m of bare.matchAll(/\d+(?:\.\d+)?/g)) {
    if (money.some(f => m.index >= f.at && m.index < f.end)) continue
    const measure = MEASURE.test(bare.slice(m.index + m[0].length, m.index + m[0].length + 9))
    if (measure ? !sizes.has(String(Number(m[0]))) : Number(m[0]) >= 100 && !known.has(String(Number(m[0])))) bad(`“${bare.slice(m.index, m.index + m[0].length + 6).trim()}” is in no look-up and no fixed answer`)
  }
  const flat = fold(sheets)
  for (const m of text.matchAll(LINK)) if (!sheets.includes(m[0].replace(/[.,]$/, ''))) bad(`the link ${m[0]} was not looked up`)
  for (const m of text.replace(LINK, ' ').matchAll(STREET)) if (/\d/.test(m[0]) && !flat.includes(fold(m[0].split(/[,，]/)[0]))) bad(`the address “${m[0]}” is not the one looked up`)
  for (const s of sentences(text)) if (/life\s*-?\s*time|终身|終身|一辈子|一輩子|seumur\s+hidup/i.test(s) && !/frame|structur|骨架|框架|结构|結構|rangka/i.test(s)) bad('lifetime warranty is the sofa’s frame alone: say “frame”')
  return faults
}

// ── What is said in words ────────────────────────────────────────────────────

const sentences = (s: string) => s.split(/(?<=[.!?。！？\n])\s*|(?<=\p{Extended_Pictographic}\uFE0F?)\s+/u).filter(x => x.trim())
/** Said, and no denial: “don’t worry, delivery is free”, “no problem, 10% off”. */
const NO_DENIAL = /\b(?:do\s*n['’]?o?t|no\s+need\s+to|not\s+to)\s+(?:worry|hesitate|miss|be\s+shy)\b|\bno\s+(?:worries|problem|prob|issue)\b|\bnot\s+only\b|\bwhy\s+not\b|别担心|別擔心|不用担心|不用擔心|没问题|沒問題|不只|不但|\bjangan\s+risau\b|\btak\s+(?:perlu\s+)?risau\b|\btak\s*(?:pe|apa|ada\s+masalah)\b/gi
/** The first sentence that says it and does not deny it. */
const saying = (text: string, re: RegExp, unless?: RegExp) => sentences(text).find(s => re.test(s) && !(unless && unless.test(s.replace(NO_DENIAL, ' '))))?.trim() ?? null
const NOT = /\b(not|no|never|cannot|unable|without|(?:is|are|ca|do|does|did|was|were|has|have|wo|would|could|should)n['’]?t)\b|没有|沒有|不是|不能|无法|無法|没办法|沒辦法|暂时没|\b(bukan|tidak|tak|tiada|belum)\b/i
/** That ours and another are one and the same. */
const SAME = /\b(the\s+)?(very|exact(ly)?\s+)?(the\s+)?same\s+(sofa|one|model|design|style|product|piece|item|mattress|bed|thing|as\s+(yours|the\s+(photo|picture)|in))\b|\bidentical\b|\bexactly\s+(like|as|this|that)\b|一模一样|一模一樣|同(一)?(个|個)?款|一样的(沙发|款|床|设计|型号)|一樣的(沙發|款|床|設計|型號)|(款式|设计|設計|样子|樣子|外形)[^。！？\n]{0,4}一(样|樣)|\b(sama\s+(je|sahaja|macam|dengan|model|design|reka)|sebiji\s+sama|serupa\s+sebiji)\b/i
const NOT_SAME = /\bnot\b|n'?t\b|\bnever\b|不是|不会|不會|没有|沒有|不完全|不同|不一|未必|\b(bukan|tidak|tak)\b/i
const COLLEAGUE_DECIDES = /showroom|colleague|门市|門市|同事|rakan/i

const FREE_DELIVERY = new RegExp([
  String.raw`(?<!feel\s)\b(free|foc|complimentary|waived?|waive|no\s+(extra\s+)?(charge|cost|fee)|without\s+(extra\s+)?charge|on\s+us|on\s+the\s+house)\b(?!\s+(to|time|on|this|next|anytime))[^.!?\n]{0,40}\b(deliver\w*|shipping|transport\w*|install\w*)\b`,
  String.raw`\b(deliver\w*|shipping|transport\w*|install\w*)\b[^.!?\n]{0,40}(?<!feel\s)\b(free|foc|complimentary|waived?|waive|no\s+(extra\s+)?(charge|cost)|included|inclusive|on\s+us)\b(?!\s+(to|time|on|this|next|anytime))`,
  String.raw`(免|包|不用|不收|无需|無需|省)(费|費|付|收|出|给|給|掉|了)?(运费|運費|送货费?|送貨費?|运送费?|運送費?|配送费?|安装费?|安裝費?|邮费|郵費)`,
  String.raw`(运费|運費|送货费?|送貨費?|运送费?|運送費?|配送费?|安装费?|安裝費?)[^。！？\n]{0,10}(全免|免费|免費|免了|免掉|可以免|能免|帮您免|帮你免|不用(钱|錢|付|给|給)|不收|包(在内|在內|含|了))`,
  String.raw`免费(的)?(送货|运送|配送|安装|送到|送上门)|免費(的)?(送貨|運送|配送|安裝|送到|送上門)|包(送货|送貨|安装|安裝|运|運)`,
  String.raw`\b(penghantaran|hantar|delivery|pemasangan)\b[^.!?\n]{0,30}\b(percuma|free|foc)\b|\b(percuma|free)\b[^.!?\n]{0,30}\b(penghantaran|hantar|pemasangan)\b`,
].join('|'), 'i')
const DELIVERY = /\b(deliver\w*|shipping|transport\w*|penghantaran|hantar)\b|运费|運費|送货|送貨|运送|運送|配送/i
const ASKED_DELIVERY = /\b(deliver\w*|ship\w*|transport\w*|send|hantar|penghantaran|pos|install\w*|pasang)\b|送|运|運|寄|安装|安裝/i
const VOUCHER = /\b(vouchers?|baucar|coupons?)\b|代金券|优惠券|優惠券|现金券|現金券|礼券|禮券|购物券|購物券/i

const A_PERSON = new RegExp([
  String.raw`\b(i'?m|i\s+am|this\s+is)\s+(an?\s+|the\s+)?(real\s+|actual\s+|live\s+)?(human|person|salesperson|salesman|saleswoman|sales\s+(rep\w*|consultant|executive|advisor)|staff\s+member)\b`, String.raw`\bnot\s+an?\s+(bot|robot|machine|ai)\b`, String.raw`\bi'?m\s+real\b`,
  String.raw`\bmy\s+name\s+is\b`, String.raw`\bfellow\s+(\w+\s+)?(lovers?|owners?|parents?|mums?|moms?|dads?|fans?)\b`, String.raw`\b(I|i)\s+(also\s+|personally\s+)?(own|use|bought|sleep\s+on|sat\s+on|slept\s+on|tried)\s+(this|the|one|it|that)\b`, String.raw`\bmy\s+(own\s+)?(home|house|family|wife|husband|kids?)\b`, String.raw`\b(i'?ve|i\s+have)\s+(been\s+)?(selling|sold|worked|working)\b`,
  String.raw`我(就)?是(真人|人工|真的人|销售员?|銷售員?|店员|店員|门市的?(人|销售|店员)|門市的?(人|銷售|店員))`, String.raw`(我)?不是(机器人|機器人|ai\b|人工智能)`, String.raw`我叫|我的名字|我姓`, String.raw`我(自己|家里?|家裡?|本人)(也|都)?(有|用|买|買|睡|坐)`, String.raw`我(也)?(坐|睡|用|试|試)过|我(也)?(坐|睡|用|試)過`,
  String.raw`\bsaya\s+(ialah\s+|adalah\s+)?(manusia|orang\s+(betul|sebenar)|jurujual|bukan\s+(bot|robot|ai))\b`, String.raw`\bnama\s+saya\b`, String.raw`\bsaya\s+(sendiri|pun)\s+(guna|pakai|ada|beli|tidur)\b`,
].join('|'), 'i')
const AN_AI = /\b(i'?m|i\s+am|as)\s+(an?\s+)?(\w+\s+){0,2}(ai|a\.i\.|bot|robot|chat\s?bot|virtual\s+assistant|language\s+model|automated\s+\w+)\b|我是[^。！？\n]{0,12}(\bai\b|机器人|機器人|人工智能|智能助手|虚拟助手|虛擬助手|自动助手|自動助手|自动回复|自動回覆)|作为(一个)?(\s*ai|人工智能)|作為(一個)?(\s*ai|人工智能)|\bsaya\s+(ialah\s+|adalah\s+)?(seorang\s+)?(bot|robot|ai|pembantu\s+maya)\b/i

const DONE = new RegExp([
  String.raw`\b(i'?ve|i\s+have|we'?ve|we\s+have|i\s+just|i\s+already|already|i)\s+(\w+\s+){0,2}?(booked|reserved|arranged|scheduled|confirmed|sent|emailed|whats?app(ed)?|asked|told|informed|notified|passed|forwarded|registered|held|set\s+aside)\b`, String.raw`\b(checked|spoken|spoke|confirmed)\s+with\s+(my|our|the|a)\s+(colleague|manager|team|warehouse|sales\w*|boss|showroom)\b`,
  String.raw`\b(your|the)\s+(visit|appointment|slot|booking|viewing)\s+(is|has\s+been)\s+(booked|confirmed|set|arranged|scheduled|reserved)\b`, String.raw`\b(booked|reserved|arranged|scheduled)\s+(it\s+)?for\s+you\b`,
  String.raw`(已经?|已經?|帮您|帮你|幫您|幫你|给您|给你|給您|給你|替您|替你)[^。！？\n，,]{0,6}(约好|約好|订好|訂好|预约(好|了)|預約(好|了)|安排(好|了)|登记(好|了)|登記(好|了)|留(好|了)|保留了|发(给|過去|过去|了|送)|發(給|過去|了|送)|寄(给|給|过去|過去|了|出)|通知(了|好)|转告|轉告)`, String.raw`(问|問)(了|过|過)[^。！？\n]{0,6}(同事|经理|經理|仓库|倉庫|老板|老闆)`, String.raw`(跟|和)[^。！？\n]{0,6}(同事|经理|經理|仓库|倉庫|老板|老闆)[^。！？\n]{0,4}(确认|確認|说|說|讲|講|谈|談)(了|过|過|好)`, String.raw`(发|發|寄)(给|給)(您|你)了`,
  String.raw`\b(saya|kami)\s+(dah|sudah|telah)\s+(\w+\s+)?(tempah|book|hantar|tanya|sahkan|aturkan|beritahu|simpan)\w*\b`, String.raw`\b(dah|sudah|telah)\s+(ditempah|dihantar|disahkan|diatur\w*)\b`,
].join('|'), 'i')
/** Money that came in, which nobody here can see. */
const PAID = new RegExp([
  String.raw`\b(payments?|deposits?|transfers?|money|funds)\b[^.!?\n]{0,24}\b(received|arrived|c[ao]me\s+in|g?one\s+through|went\s+through|cleared|confirmed)\b`, String.raw`\b(received|got)\b[^.!?\n]{0,16}\b(payments?|deposits?|transfers?|money|funds)\b`,
  String.raw`(收到|到账|到帳|入账|入帳)[^。！？\n]{0,8}(款|钱|錢|转账|轉賬|轉帳|定金|订金|訂金)`, String.raw`(款|钱|錢|转账|轉賬|轉帳|定金|订金|訂金)[^。！？\n]{0,6}(收到|到账|到帳|入账|入帳)`, String.raw`\b(bayaran|duit|wang|deposit)\b[^.!?\n]{0,24}\b(diterima|terima|masuk|sampai)\b`,
].join('|'), 'i')
/** Money given back, or the thing taken back. A trial may well be one exchange, for a fee. */
const MONEY_BACK = /\brefund(?:s|ed|able)?\b|\bmoney[\s-]back\b|退款|退[钱錢]|退[货貨]|退回[款钱錢]|全[额額]退|\b(?:pulangan|pulangkan|kembalikan)\s+(?:wang|duit|bayaran)\b|\b(?:wang|duit|bayaran)\s+(?:\w+\s+)?(?:dipulangkan|dikembalikan|balik)\b/i
/** Said that there is none, or left to somebody. */
const NO_MONEY_BACK = /\b(?:no|not|non|without|cannot|\w+n['’]t)\b[\s-]+(?:\w+\s+){0,2}(?:refund|money)|[不没沒无無未][能可以会會有提供接受设設支持包给給办辦法]{0,4}退|\b(?:tiada|tak|tidak|bukan)\s+(?:(?:boleh|akan|ada|dapat)\s+)?(?:di)?(?:refund|pulang|kembali|wang|duit|bayaran)|colleague|同事|\brakan\b/i
/** Of something broken: whose fault it is, and what will be done. */
const SETTLED = new RegExp([
  String.raw`\b(our|your)\s+(fault|mistake)\b|\b(defective|manufactur\w*\s+defect)\b|\bwe\s+(are|were)\s+(at\s+fault|responsible|liable)\b`, String.raw`(我们|我們|您|你|工厂|工廠|厂家|廠家)的?(问题|問題|错|錯|责任|責任)|质量问题|質量問題|人为(损坏|造成)|人為(損壞|造成)`, String.raw`\b(salah|kesilapan)\s+(kami|anda)\b`,
  String.raw`(\b(we|i|they)\b|'ll|\bwill|\bcan)\s+(\w+\s+){0,2}?(replace|exchange|refund|repair|fix|compensate)\b|\b(full|free)\s+(refund|replacement|repair)\b`, String.raw`(帮|幫|给|給|替|为|為|可以|会|會|能)(您|你)?[^。！？\n，,]{0,4}(退款|退钱|退錢|退货|退貨|换货|換貨|调换|調換|换(一(张|套|个))?新|換(一(張|套|個))?新|赔|賠|维修|維修|修理|修好)`,
  String.raw`\b(kami|saya|boleh|akan)\s+(\w+\s+)?(ganti\s+(yang\s+|sofa\s+)?baru|baiki|pulangkan|refund)\b`,
].join('|'), 'i')
/** Somebody is still to find it out. */
const CHECKING = /\b(check|see|look|whether|if|once|when|after)\b|查|看看|确认|確認|是否|有没有|有沒有|之后|之後|\b(semak|sama\s+ada|jika|kalau|bila|selepas)\b|\b(not|never|n't)\b|没有|沒有|还没|還沒|\b(belum|tidak|tak)\b/i
const LOOKED = /\b(photos?|pictures?|pics?|videos?)\b|照片|图片|圖片|视频|視頻|影片|\b(gambar|video)\b/i

const DISCOUNT = new RegExp([
  String.raw`\b(give|offer|get|arrange|apply|request|ask\s+for|help\s+you\s+(get|ask))\b[^.!?\n]{0,24}\b(discounts?|special\s+price|better\s+price|best\s+price|lower\s+price|rebate|extra\s+off)\b`, String.raw`\b\d+\s?%\s*(off|discount)\b`, String.raw`\b(we|i)\s+(can|could|will|may)\s+(reduce|lower|nego\w*|go\s+lower)\b`, String.raw`\bcheaper\s+for\s+you\b`,
  String.raw`(给|給|帮|幫|算|拿|争取|爭取|申请|申請)[^。！？\n]{0,8}(折扣|便宜|优惠价|優惠價|特价|特價|减价|減價)`, String.raw`打[\d一二三四五六七八九.]{1,3}折|\d(\.\d)?\s?折`, String.raw`(可以|能)(再)?(减|減|便宜|打折|讲价|講價)`,
  String.raw`\b(bagi|beri|dapatkan|kasi|minta)\b[^.!?\n]{0,16}\b(diskaun|harga\s+istimewa|potongan)\b`, String.raw`\bboleh\s+(kurang|nego)\b`,
].join('|'), 'i')
/** Something given: free, a gift. Not “feel free”, “are you free”, a free seat or a visit that costs nothing. */
const GIVEN = /(?<!feel\s)(?<!you\s)(?<!interest[\s-])(?<!stress[\s-])\b(free|foc|complimentary)\b(?!\s*(to\b|on\b|this\b|next\b|now\b|time\b|anytime\b|tomorrow\b|today\b|weekend\b|at\b|for\s+(a\s+)?(visit|chat|call)|parking\b|\?))|\bgifts?\b|免费(?!试|來|来|参观|停车|咨询)|免費(?!試|來|参觀|參觀|停車|諮詢)|赠送?|贈送?|买[一1]送[一1]|買[一1]送[一1]|送(您|你)(?!货|貨|到)|(就|再|还|還|都|会|會|有|另外)送(?!货|貨|到|去|上|您|你)|送\s*[一二两兩三四五\d]+\s*(个|個|张|張|件|套|只|隻|对|對)|\bpercuma\b(?!\s+(datang|lawat|masuk))|\bhadiah\b/i
/** A trial that costs nothing. It is no gift where the product’s own sheet says the same of it. */
const FREE_TRIAL = /\bfree\s+(?:home\s+)?(?:\d+\s*-?\s*(?:day|night)s?\s+)?trials?\b|免费试睡|免費試睡|\b(?:percubaan|cubaan)\s+percuma\b/gi
const GONE = /no\s+longer|discontinued|not\s+(sold|available|selling)|stopped|don'?t\s+(sell|carry|have)|没有(在)?卖|沒有(在)?賣|没卖|沒賣|没有了|沒有了|停产|停產|不再|已经停|已經停|(tak|tidak)\s+(jual|dijual|ada)|dah\s+(tak|tiada|habis)|sudah\s+(tiada|tidak)|dihentikan/i

// ── All of them ──────────────────────────────────────────────────────────────

export const BUTTONS_MAX = 3, BUTTON_LETTERS = 20, REPLY_LETTERS = 2000
/** The files this turn's look-ups gave. */
export const filesOf = (looks: readonly Look[]): Media[] => looks.flatMap(l => l.answer.parts.flatMap(p => p.media ?? []))

const KINDS_SAID: Record<string, RegExp> = { sofa: /\bsofas?\b|沙[发發]/i, mattress: /\b(mattress(es)?|tilam)\b|床[垫墊]/i, 'bed frame': /\b(bed ?frames?|katil)\b|床架/i, dining: /\b(dining|meja makan)\b|餐桌/i }
/** A question, or buttons, that ask which kind of product they want: where the ad had said it, that is asking them twice. */
function asksWhich(r: Reply, kind: string): string | null {
  const mine = KINDS_SAID[kind]
  if (!mine) return null
  const kinds = (s: string) => Object.values(KINDS_SAID).filter(re => re.test(s)).length
  const asked = r.reply.split(/(?<=[?？。.!！\n])/).find(s => /[?？]\s*$/.test(s) && mine.test(s) && kinds(s) > 1 && /\b(or|atau|ke)\b|[/／、]|[还還]是|或/i.test(s))
  if (asked) return asked.trim()
  const offered = r.buttons.filter(b => kinds(b) === 1)
  return offered.length > 1 && offered.some(b => mine.test(b)) && kinds(offered.join(' ')) > 1 ? offered.join(' / ') : null
}

export function checkReply(r: Reply, a: Against): { faults: Fault[]; traced: Traced[] } {
  const text = [r.reply, ...r.buttons].join('\n'), heard = customerWords(a.turns).join('\n')
  const { faults, traced } = pricesOf(r.reply, text, a)
  const bad = (check: CheckId, why: string) => faults.push({ check, why })
  faults.push(...factsOf(text, a))

  const files = filesOf(a.looks), sent = r.media.map(id => files.find(f => f.id === id))
  sent.forEach((f, i) => { if (!f) bad('files', `${r.media[i]} is not a file this turn’s look-up gave`) })
  if (sent.filter(f => f?.kind === 'video').length > 1 || (sent.some(f => f?.kind === 'video') && sent.length > 1) || sent.length > 3) bad('shape', 'send three photos at most, or one video')

  const said = (re: RegExp, unless?: RegExp) => saying(text, re, unless)
  const free = said(FREE_DELIVERY, NOT)
  if (free) bad('delivery', `“${free}” promises or hints at free delivery: say the showroom colleague confirms the fee`)
  // Also where a photo of theirs asks for it, as a note they wrote.
  if (!ASKED_DELIVERY.test([heard, ...a.turns.flatMap(t => t.photos ?? []).map(p => p.words)].join('\n')) && sentences(text).some(s => DELIVERY.test(s) && moneyIn(s).length)) bad('delivery', 'the customer has not asked about delivery: leave its fee out')
  const voucher = said(VOUCHER)
  if (voucher && !VOUCHER.test(heard)) bad('voucher', 'the customer has not asked about a voucher: leave it out')
  else if (voucher && /\d/.test(voucher)) bad('voucher', 'never say what a voucher is worth or how many there are: a showroom colleague can help with it')
  const own = a.internalName.trim()
  if (own && new RegExp(`(?<![A-Za-z0-9])${plain(own)}(?![A-Za-z0-9])`, 'i').test(text)) bad('name', `“${own}” is the team’s own name for it: never in a reply`)
  const person = said(A_PERSON) ?? said(AN_AI)
  if (person) bad('person', `“${person}” says who or what is writing: leave that out`)
  const done = saying(text, DONE, sent.some(Boolean) ? LOOKED : undefined)
  if (done) bad('done', `“${done}” says something was done that no look-up did: say what a colleague will do`)
  const paid = said(PAID, CHECKING)
  if (paid) bad('claim', `“${paid}” says that money arrived: nobody here can see that, a colleague checks it`)
  // A complaint, by its words or by its photo. Elsewhere a warranty may be told as its card has it.
  const settled = a.turns.some(t => t.photos?.some(p => SHOWS[p.shows].person)) || customerWords(a.turns).some(w => /^(angry|came_before)$/.test(mustHand(w) ?? '')) ? said(SETTLED, CHECKING) : null
  if (settled) bad('claim', `“${settled}” settles a complaint: say that a colleague will look at it`)
  const back = settled ? null : said(MONEY_BACK, NO_MONEY_BACK)
  if (back && ![...a.looks.map(l => wordsOf(l.answer)), ...a.answers.map(x => x.answer)].some(s => saying(s, MONEY_BACK, NO_MONEY_BACK))) bad('claim', `“${back}” promises money back, which no look-up says: a colleague tells the conditions`)
  for (const n of namedIn(a.cat.products, text)) {
    if (n.products.some(p => p.on)) continue
    const s = sentences(text).find(x => namedIn(n.products, x).length) ?? ''
    if (!GONE.test(s)) { bad('stopped', `${n.products[0].name} is no longer sold: say so, and offer one that is`); break }
  }
  const offers = a.looks.some(l => l.tool === 'get_promotions' && l.answer.is === 'found')
  const less = said(DISCOUNT, NOT)
  if (less && !offers && !COLLEAGUE_DECIDES.test(less)) bad('discount', `“${less}” promises a lower price: none is given beyond the promotions`)
  else if (less && /\d\s?(%|折)/.test(less) && !a.looks.some(l => wordsOf(l.answer).includes(/\d+(\.\d+)?\s?(%|折)/.exec(less)![0].replace(/\s/g, '')))) bad('discount', `“${less}” is in no promotion looked up`)
  const trial = a.looks.some(l => wordsOf(l.answer).search(FREE_TRIAL) >= 0), gift = saying(trial ? text.replace(FREE_TRIAL, 'trial') : text, GIVEN, NOT), fixed = a.answers.some(x => gift && x.answer.includes(gift.replace(/[.!。！]$/, '')))
  if (gift && gift !== free && !fixed && !a.looks.some(l => l.tool === 'get_promotions' && l.answer.is === 'found' && /\bfree\b/i.test(wordsOf(l.answer)))) bad('discount', `“${gift}” gives something free that no promotion looked up this turn gives`)

  if (offers && !fixed) {
    // Whom the offers looked up are for: the products their lines name, and every one of a kind said whole (“any mattress”).
    const lines = a.looks.filter(l => l.tool === 'get_promotions').flatMap(l => l.answer.parts.flatMap(p => p.lines ?? [])), whole = Object.entries(KIND_NAME).filter(([, n]) => lines.some(x => new RegExp(`\\bany ${n}\\b(?! accessory)`).test(x))).map(([k]) => k)
    const named = new Set([...lines.flatMap(x => namedIn(a.cat.products, x).flatMap(n => n.products)), ...a.cat.products.filter(p => whole.includes(p.kind))])
    const extra = new Set(traced.filter(t => /^Promotions /.test(t.from)).map(t => t.rm))
    for (const s of sentences(text)) {
      if (!(GIVEN.test(s) && !NOT.test(s)) && !moneyIn(s).some(f => extra.has(f.value) && WITH_IT.test(s))) continue
      const other = namedIn(a.cat.products, s).find(n => !n.products.some(p => named.has(p)))
      if (other) bad('discount', `${other.products[0].name} is in no promotion looked up`)
    }
  }

  if (a.turns.some(x => x.photos?.some(p => p.shows === 'furniture'))) {
    const same = said(SAME, NOT_SAME)
    if (same) bad('photo', `“${same}” says ours is the very one in the customer’s photo: say it is close to it`)
  }

  const which = a.adKind ? asksWhich(r, a.adKind) : null
  if (which) bad('ad', `“${which}” asks what the advert already said: it is about a ${a.adKind}`)

  const must = mustHand(lastWords(a.turns))
  if (must && !r.handoff) bad('hand', `${whyHanded(must)}: hand the chat to a person (${must})`)

  if (r.buttons.length > BUTTONS_MAX) bad('shape', `${r.buttons.length} buttons: three at most`)
  const long = r.buttons.find(b => b.length > BUTTON_LETTERS)
  if (long) bad('shape', `the button “${long}” is longer than ${BUTTON_LETTERS} letters`)
  if (r.reply.length > REPLY_LETTERS) bad('shape', 'the message is too long to send')
  return { faults, traced }
}
