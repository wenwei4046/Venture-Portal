// Lead View › Calendar › Reminders (2027-01-02): what code does with words on both sides of the agent (nino.ts). Before it: what never leaves, and nothing more is cut than that.
// After it: what stops a message that nobody reads from going out, each fault told to the agent, who writes it again once. The agent keeps its rules by itself; this catches a slip.
// Every list here was tried on 107 messages as they come and on 125 made to be wrong or right (2 Jan 2027): what is added must let the first go. Pure, tested in nino-words.test.ts.

import { officeTime } from '@/lib/office-time'
import { saidIn } from '@/lib/leads/voice/for-ai'
import type { ToRemind, Written } from './nino'
import type { Lang } from './remind'

// ── The day, by its names ──

export const WEEKDAYS: Readonly<Record<Lang, readonly string[]>> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], zh: ['礼拜日', '礼拜一', '礼拜二', '礼拜三', '礼拜四', '礼拜五', '礼拜六'], ms: ['Ahad', 'Isnin', 'Selasa', 'Rabu', 'Khamis', 'Jumaat', 'Sabtu'],
}
const NEAR: Readonly<Record<string, Record<Lang, string>>> = {
  '-1': { en: 'yesterday', zh: '昨天', ms: 'semalam' }, 0: { en: 'today', zh: '今天', ms: 'hari ini' }, 1: { en: 'tomorrow', zh: '明天', ms: 'esok' }, 2: { en: 'the day after tomorrow', zh: '后天', ms: 'lusa' },
}
/** How many days from now the visit is, by the office's calendar. */
const daysTo = (start: string, now: Date) => Math.round((Date.parse(officeTime(start).format('YYYY-MM-DD')) - Date.parse(officeTime(now.toISOString()).format('YYYY-MM-DD'))) / 864e5)
/** What the day may be called: tomorrow · Sunday · 明天 · 礼拜日 · esok · Ahad. */
export const callIt = (start: string, now: Date) => (['en', 'zh', 'ms'] as const).flatMap(l => [NEAR[daysTo(start, now)]?.[l], WEEKDAYS[l][officeTime(start).day()]].filter(Boolean))

// ── What never leaves: a phone number, an e-mail, an IC, a home address ──

const MAIL = /[\w.+-]+@[\w-]+\.[\w.]+/g
const IC = /(?<!\d)\d{6}[\s-]?\d{2}[\s-]?\d{4}(?!\d)/g
const PHONE = /(?<!\d)(?<!\d[.,])(?:(?:\+?6[\s-]?)?0[\s-]?\d{1,2}[\s.-]?\d{3,4}[\s.-]?\d{3,4}|\+\d[\d\s-]{6,14}\d|1\d[\s-]?\d{3,4}[\s-]\d{4})(?!\d)(?!,\d{3})/g
const STREETS = 'jalan|jln|lorong|lrg|lebuhraya|lebuh|persiaran|lengkok|taman|tmn|kampung', HOMES = 'kg|apartment|apt|condominium|condo|residensi|residence'
/** A day, an hour and a few small words are never part of a street's name; "jalan jam" is the traffic and "jalan kaki" on foot. */
const NOT_NAME = String.raw`(?!(?:mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?|sun)(?:day)?\b|(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad|esok|lusa|jam|kaki|sesak|boleh|nak|tak|can|cannot|could|i|on|so)\b|\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm|pagi|petang|malam)\b)`
/** The same with a capital, as a word of its own begins. */
const NOT_DAY = `(?!(?:${WEEKDAYS.en.concat(WEEKDAYS.ms).join('|')}|Mon|Tues?|Wed|Thu(?:rs)?|Fri|Sat|Sun|Can|Cannot|Could|I|We|On|Boleh|Esok|Nak|Tak)\\b)`
/** In the order they are looked for; the word alone ("my condo lift", "jalan jam", "balik kampung") is a word, and what follows a street's name stays. */
const ADDRESS: readonly RegExp[] = [
  // 12, Jalan Mawar 3 · no 5 lorong kiri: a number before it makes the next word its name, whatever its capitals.
  new RegExp(String.raw`\b(?:no\.?\s*)?\d+[a-z]?(?:[-/]\d+[a-z]?)*\s*,?\s+(?:${STREETS})\b\.?\s+${NOT_NAME}[\w'’/-]+(?:\s+\d+[a-z]?(?:/\d+[a-z]?)*\b(?!\s?(?:am|pm|seat|orang)))?`, 'gi'),
  // Jalan Mawar 3/2 · Taman Tun: capitals and figures alone, as many as there are.
  new RegExp(String.raw`(?<!\d\s?)\b(?:${`${STREETS}|${HOMES}`.split('|').map(w => `[${w[0].toUpperCase()}${w[0]}]${w.slice(1)}|${w.toUpperCase()}`).join('|')})\b\.?(?:,?\s+${NOT_NAME}${NOT_DAY}(?:[A-Z][\w'’-]*|\d[\w/-]*))+`, 'g'),
  // jalan mawar 3
  new RegExp(String.raw`\b(?:jalan|jln|lorong|lrg)\s+${NOT_NAME}[a-z]+\s+\d+(?:/\d+)*[a-z]?\b(?!\s?(?:am|pm|seat|orang|min|jam))`, 'gi'),
  // SS2/24 · USJ 2/4C · PJS 7/15 · B-12-3A · Lot 12 · unit 12-3 (never "2 unit 3 seater")
  /\b(?:ss|usj|pjs|pju|bu|sd|seksyen|section)\s?\d+[a-z]?\/\d+[a-z]?(?:\/\d+[a-z]?)?\b/gi, /\b[A-Z]{1,2}-\d{1,2}[A-Z]?-\d{1,3}[A-Z]?\b/g, /(?<!\d\s?)\b(?:lot|unit|blok|block)\s+(?:[a-z]-?)?\d+[\w/-]*\b(?!\s*(?:seat|orang|person|pax))/gi,
  // 47500 Subang Jaya
  new RegExp(String.raw`\b\d{5}(?:\s+${NOT_DAY}[A-Z][A-Za-z]+)+`, 'g'),
]
const plain = (s: string) => s.toLowerCase().replace(/\bjalan\b/g, 'jln').replace(/[^a-z0-9]/g, '')
/** What is private taken out, and nothing else of the line. `ours`: the showroom's own address, however much of it they write, stays: "can I come to Jalan Utara on Sunday?" */
export function hide(text: string, ours = ''): string {
  const here = plain(ours)
  return ADDRESS.reduce((t, re) => t.replace(re, m => (here.includes(plain(m)) ? m : '(address)')), text.replace(MAIL, '(email)').replace(IC, '(IC)').replace(PHONE, '(phone)'))
}

// ── What no reminder says ──

/** An hour or a part of the day, in three languages; or that any hour will do. */
const HOUR = new RegExp([
  String.raw`\b\d{1,2}([:.]\d{2})?\s?(am|pm)\b`, String.raw`\b(morning|noon|afternoon|evening|tonight|(?<!good\s)night(?!['’]s|\s?stand)|o'?clock|any\s?time|whenever|after (?:work|lunch|dinner)|pagi|tengah\s?hari|petang|(?<!tidur\s)malam|pukul|bila-bila)\b`,
  String.raw`\b(?<!look(?:ing)?\s)at\s(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b`, '早上|上午|中午|下午|傍晚|晚上(?!睡)|今晚|明晚|明早|凌晨|早安|午安|晚安|随时|隨時|下班|放工',
  '(?<![一有几幾])[二两兩三四五六七八九十]+\\s?[点點]|(?<=[天日一二三四五六十])一[点點](?![点點儿兒都也])|一[点點](?=[半钟鐘见見等])',
].join('|'), 'i')
/** What no reminder speaks of: money, offers, stock, delivery, warranty. */
const TRADE = new RegExp([
  String.raw`\brm\s?\d|\bringgit\b|%|\b(?:from|dari)\s*2990\b|2990\s*起|\b2990\s+(?:only|sahaja|je)\b`,
  String.raw`\b(percent|(?<!\b(?:feel|still|you|be|you\sare|you['’]re)\s)free(?!\s+to\b)|gifts?|vouchers?|coupons?|discounts?|promo(tion)?s?|(?:an|the|our|new|special|latest|great|on|year)\s+offers?|sales?|deals?|clearance|rebates?|prices?|cheap(er|est)?|budgets?|affordable|complimentary|deposits?|payments?|pay(?!\s+(?:us\s+)?a\s+visit)|instal?lments?|refund\w*|exchange|warrant\w*|guarantee\w*|deliver\w*|in stock|stocks?|still available|on display|(?:only\s+)?a few left|selling fast)\b`,
  String.raw`\b(percuma|hadiah|diskaun|baucar|promosi|tawaran|jualan|harga|murah|bajet|jimat|berbaloi|deposit|ansuran|bayar\w*|waranti|jaminan|(?:di)?hantar|menghantar|penghantaran|stok|masih ada)\b`,
  '免费|免費|赠|贈|礼物|禮物|礼品|禮品|优惠|優惠|特惠|折扣|打折|[一二两兩三四五六七八九\\d]折|促销|促銷|特价|特價|减价|減價|有[^，。！？]{0,6}活[动動]|价钱|價錢|价格|價格|便宜|划算|劃算|预算|預算|订金|訂金|定金|付款|付钱|分期|保修|(?<![易好])保[养養]|保用|保固|退[换換货貨]|现货|現貨|有货|有貨|剩|试睡[^，。！？]{0,4}[晚夜天]|[百千万萬][块塊]|库存|庫存|送货|送貨|送(?=[枕床椅礼禮到上])|运费|運費|令吉',
].join('|'), 'i')
/** What nobody did for them, or will. */
const PROMISE = new RegExp([
  String.raw`\breserv\w*\b|\b(?:have|has|had|'ve|’ve|is|are|been|being|we|will|already|all)\s+(?:\w+\s+)?(?:kept|prepare[ds]?|preparing|arrange[ds]?|set aside|put aside)\b`, String.raw`\b(?:keep|keeping|hold|holding|set|put)\s+(?:it|one|them|the \w+)\s+(?:for|aside|ready)\b|\bsave\s+(?:you|the|a)\b`,
  String.raw`\bready for you\b|\b(?:samples?|everything|sofas?|set|it|them|mattress(?:es)?)\s+(?:will be\s+|is\s+|are\s+)?(?:all\s+)?ready\b`,
  String.raw`\b(?:kami|saya|dah|telah|akan)\s+simpan|\b(?:di)?simpankan\b|\b(?:di|me[mn]y?|men)?(?:sediakan|yediakan|siapkan|yiapkan)\b|\b(?:dah|sudah|telah) sedia\b`,
  '(帮|幫|替|为|為|给|給)(你|您|妳)们?(留|准备|準備|预留|預留|安排|备)|(我们|我們|已经|已經|都|会|會)[^，。！？]{0,3}(准备|準備|安排|留)(?!好?了?[吗嗎没沒])|(留|准备|準備|预留|預留|安排)好(?!了?[吗嗎没沒])|预留|預留',
].join('|'), 'i')
/** Who is writing: a machine, a name, or one person. Under the message stands that it is automatic. */
const SELF = new RegExp([
  String.raw`\b(ai|a\.i\.|bot|robot|chatbot|assistant|automated|auto-?repl\w+|my name is|nama saya|pembantu|(?:mesej|balasan) automatik)\b`, String.raw`\bthis is (?!your|the|a\b|just|our)[a-z]+ (from|here|at)\b|\bit['’]?s\s+\w+\s+(from|here)\b|,\s*\w+ here\b`, String.raw`(?<![\w'’])(i|i['’]\w+|my|saya|aku)(?![\w'’])`,
  '机器人|機器人|人工智能|自动[回发]|自動[回發]|助理|助手|(这边|這邊|这里|這裡|我们|我們)是|我(?![们們])',
].join('|'), 'i')
const LINK = /https?:|www\.|\.(com|my|gl)\b|[*_#`<>]|^\s*[-•]/im
/** Nothing of their health or their family's. */
const BODY = /\byour (?:back|knees?|neck|shoulders?)\b|\b(?:pain|stroke|surgery|pregnan\w*|divorce\w*|sakit|pinggang|lutut|hamil)\b|腰|膝|背痛|手术|手術|中风|中風|怀孕|懷孕|离婚|離婚/i
/** Of a visit missed: whose fault it was. */
const BLAME = /\b(?:waited|waiting|turn(?:ed)? up|show(?:ed)? up|did(?: not|n['’]?t) (?:come|show|turn)|tunggu(?:kan)? (?:awak|anda)|tak (?:jadi )?datang)\b|等(?:了|着|著)?[你您]|没来|沒來|爽约|爽約/i
/** Every word for a day, and how far off it is, or which day of the week. */
const DAY_WORDS: ReadonlyArray<[RegExp, number | ((d: string) => number)]> = [
  [/the day after tomorrow|大?后天|大?後天|\blusa\b/gi, (w: string) => (/大/.test(w) ? 3 : 2)], [/(?<!day after\s)\b(tomorrow|tmr|tmrw|esok|besok)\b|明天|明日/gi, 1], [/\b(today|hari ini)\b|今天|今日/gi, 0], [/\b(yesterday|semalam|kelmarin)\b|昨天|昨日/gi, -1],
]
const WEEK_WORDS = /\b(sun|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?)(day)?\b|(礼拜|禮拜|星期|周|週)([一二三四五六日天])|\b(ahad|hari minggu|isnin|selasa|rabu|khamis|jumaat|sabtu)\b/gi
/** "The one you sat on", "sun": no day without its capital. */
const NO_DAY = /^(sun|mon|wed|sat)$/
const VAGUE = /\b(this|next|coming)\s+(week|weekend|month)|\bnext\s+(sun|mon|tue|wed|thu|fri|sat)\w*|\bminggu (ini|depan)\b|\b(ahad|isnin|selasa|rabu|khamis|jumaat|sabtu)\s+depan\b|(这|這|下)(个|個)?(周末|週末|礼拜|禮拜|星期|周|週)(?![一二三四五六日天])|下(个|個)?(礼拜|禮拜|星期|周|週)[一二三四五六日天]/i
const weekdayOf = (w: string): number => {
  const zh = w.match(/[一二三四五六日天]$/)
  if (zh) return '日一二三四五六'.indexOf(zh[0] === '天' ? '日' : zh[0])
  const ms = /minggu/i.test(w) ? 0 : WEEKDAYS.ms.findIndex(d => d.toLowerCase() === w.toLowerCase())
  return ms >= 0 ? ms : ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(w.slice(0, 3).toLowerCase())
}
/** A size or a number of seats, as they are said here: 3-seater · 6 orang · 1米8. It may stand in figures where the chat or the visit has the same. */
const SIZE = /\b(\d{1,3})(?:\.\d)?\s?[-–]?\s?(seat(?:er|s)?|orang|kerusi|people|persons?|pax|kaki|ft|feet|foot|inch(?:es)?|in|cm|m\b|座|人位|人座|人|尺|呎|寸|吋|米\d?|厘米|公分|")/gi
/** 1+2+3 · 180 x 200: word for word as the chat has it. */
const SET = /\d+(?:\s?[+x×]\s?\d+)+/gi
const ZH_N: Readonly<Record<string, string>> = { 一: '1', 二: '2', 两: '2', 兩: '2', 三: '3', 四: '4', 五: '5', 六: '6', 七: '7', 八: '8', 九: '9', 十: '10' }
const FOR = /\bfor (\d{1,2})\b(?!\s?(?:am|pm))/gi
const sizes = (s: string) => { const t = s.replace(/[一二两兩三四五六七八九十](?=\s?(?:人|座|尺|呎|米))/g, c => ZH_N[c]); return new Set([...t.matchAll(SIZE), ...t.matchAll(FOR)].map(m => m[1])) }
const TITLES = /(?<![a-z])(mr|mrs|ms|mdm|madam|sir|encik|puan|cik|tuan|kak|akak|abang|bang|uncle|auntie|aunty|boss)(?![a-z])|先生|小姐|女士|太太|师傅|老板|阿姨|叔叔|[姐哥]/gi
const CJK = /[\u3400-\u9fff]/
const MALAY = /\b(saya|awak|kamu|anda|kami|kita|nak|mahu|boleh|ada|tak|dah|berapa|harga|dengan|untuk|macam|mana|bila|yang|tu|ni|ke|di|dan|esok|semalam|jumpa|datang|jadi|cuba|tengok|lihat|sempat|petang|pagi|malam|tengah|hari|terima|kasih|rumah|singgah)\b/gi
const malay = (t: string) => t.match(MALAY)?.length ?? 0
/** Words enough to tell a language by: not an ok, a number or a sticker. */
const worded = (t: string) => !/^\[[A-Z]/.test(t) && (CJK.test(t) || (t.match(/[a-z]{2,}/gi) ?? []).length > 2)
const LANG: Readonly<Record<Lang, string>> = { en: 'English', zh: 'Chinese', ms: 'Malay' }
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What stops a message from going, each told to the agent, who writes it again once; none: it goes as it is. */
export function reminderFaults(w: Written, r: ToRemind, now: Date): string[] {
  if (w.send !== 'yes') return w.why ? [] : ['Say in why what you saw, in one short English sentence.']
  // A customer may be called Ai Ling, May or Khamis, in capitals or not, and 林志强 is 志强: their name is no word of the message.
  const named = [r.name, ...r.name.split(/\s+/), ...(r.name.match(/[\u3400-\u9fff]{3,4}/g) ?? []).map(n => n.slice(-2))].filter(s => s.length > 1).sort((a, b) => b.length - a.length)
  const all = named.reduce((s, n) => s.replace(new RegExp(`(?<![a-z])${escaped(n)}(?![a-z])`, 'giu'), ' '), `${w.opening}\n${w.closing}`)
  const theirs = r.chat.filter(m => m.direction === 'in').map(saidIn).filter(worded), known = [r.name, r.products, r.kinds.join(' '), ...r.chat.map(saidIn)].join('\n'), out: string[] = []
  const no = (fault: unknown, words: string) => { if (fault) out.push(words) }, found = (re: RegExp, words: (it: string) => string) => { const m = all.match(re); if (m) out.push(words(m[0].trim())) }
  no(!w.opening || !w.closing, 'Write both the opening and the closing.')
  no(w.opening.length > 320 || w.closing.length > 120, 'It is too long: one or two short sentences, and one short question.')
  no(!/[?？]/.test(w.closing), 'The closing asks them, with a question mark.')
  found(HOUR, it => `It names an hour or a part of the day (“${it}”). That stands below your words already.`)
  found(TRADE, it => `It speaks of “${it}”. Nothing about prices, offers, gifts, stock, delivery, warranty or payment.`)
  found(PROMISE, it => `“${it}”: nothing was kept, prepared or arranged for them, and nothing will be.`)
  found(SELF, it => `“${it}”: write as we, and say nothing of who or what is writing.`)
  found(BODY, it => `“${it}”: nothing about health or family troubles.`)
  if (r.kind === 'missed') found(BLAME, it => `“${it}” blames them.`)
  no(LINK.test(all), 'No link, no list and no markdown.')
  // The day, by no other name than its own.
  const off = daysTo(r.start, now), day = officeTime(r.start).day()
  const wrong = [...DAY_WORDS.flatMap(([re, is]) => [...all.matchAll(re)].filter(m => (typeof is === 'number' ? is : is(m[0])) !== off).map(m => m[0])), ...[...all.matchAll(WEEK_WORDS)].filter(m => weekdayOf(m[0]) !== day && !NO_DAY.test(m[0])).map(m => m[0]), ...(all.match(VAGUE) ?? []).slice(0, 1)]
  no(wrong.length, `“${wrong[0]}” is not what the day of the visit is called. It may be called ${callIt(r.start, now).join(', ')}.`)
  // Figures: a brand's and a showroom's name, a product's as the visit has it, and a size the chat has.
  const names = [r.shop.name, r.brand, "2990's", '2990s', '2990', ...r.products.split(/[,，·/]/)].map(s => s.trim()).filter(s => /\d/.test(s)).sort((a, b) => b.length - a.length)
  const has = sizes(known), close = (s: string) => s.replace(/\s/g, '').toLowerCase()
  const bare = names.reduce((t, n) => t.replaceAll(n, ' '), all).replace(SET, m => (close(known).includes(close(m)) ? ' ' : m)).replace(SIZE, (m, n) => (has.has(n) ? ' ' : m)).replace(FOR, (m, n) => (has.has(n) ? ' ' : m))
  no(/\d/.test(bare), `It has a figure the chat has not (“${bare.match(/.{0,8}\d.{0,8}/)?.[0].trim()}”). Leave it out.`)
  // Another showroom, by its name or its letters: Kelana Jaya, KJ, PJ.
  const other = r.others.map(o => o.replace(/\b(2990'?s?|carr?es+s?|mini)\b/gi, '').trim()).filter(o => o.length > 1 && !r.shop.name.toLowerCase().includes(o.toLowerCase())).find(o => [o, o.split(/\s+/).map(x => x[0]).join('')].some(n => n.length > 1 && new RegExp(`\\b${escaped(n)}\\b`, 'i').test(all)))
  no(other, `The visit is at ${r.shop.name}, not at ${other}.`)
  const title = [...all.matchAll(TITLES)].map(m => m[0]).find(t => (CJK.test(t) ? !known.includes(t) : !new RegExp(`(?<![a-z])${t}(?![a-z])`, 'i').test(known)))
  no(title, `“${title}”: the chat does not call anybody so.`)
  const greeted = w.opening.match(/^(?:Hi|Hello|Hey|Hai|Dear|Salam)[\s,]+([A-Z][\w'’-]+)/)?.[1] ?? w.opening.match(/^([\u3400-\u9fff]{2,4}?)[，,]?\s?[你您]好/)?.[1]
  no(greeted && !known.toLowerCase().includes(greeted.toLowerCase()), `“${greeted}”: that is not what they are called.`)
  no((all.match(/\p{Extended_Pictographic}/gu) ?? []).length > 2, 'One emoji at most.')
  // In one language, and it is theirs: a product may keep its name.
  const shown = r.products ? all.replaceAll(r.products, '') : all, written: Lang = CJK.test(shown) ? 'zh' : malay(shown) > 1 ? 'ms' : 'en'
  no(written !== w.language, `It is not written in ${LANG[w.language]}.`)
  no(theirs.length && (w.language === 'zh' ? !theirs.some(t => CJK.test(t)) : w.language === 'ms' ? !theirs.some(t => malay(t)) : theirs.every(t => CJK.test(t) || malay(t) > 1)), 'It is not in the language they write in.')
  return out
}
