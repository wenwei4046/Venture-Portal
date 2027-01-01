// Lead View › AI Agent, one message answered (2027-01-02, PR 4 of its plan): what code alone reads in a customer's message, and the few
// sentences code says itself. English, Chinese and Malay. Pure.

import type { Turn } from '../ai'
import { asksForPerson } from '../template'
import type { Hand } from './why'

// ── What the customer says ───────────────────────────────────────────────────

export const customerWords = (turns: readonly Turn[]) => turns.filter(t => t.who === 'customer').map(t => t.text)
export const lastWords = (turns: readonly Turn[]) => customerWords(turns).at(-1) ?? ''

/** "Are you a bot?", "你是真人吗?", "ni bot ke?" */
const IF_AI = new RegExp([
  String.raw`\b(are|r)\s+(you|u|this|these)\s+(really\s+)?(an?\s+)?(real|human|person|bot|robot|ai|machine|automated|chat\s?bot|chatgpt)\b`,
  String.raw`\b(is|are)\s+(this|it|there|that)\s+(really\s+)?(an?\s+)?(real\s+|actual\s+)?(bot|robot|ai|human|auto(mated|matic)?|machine|chat\s?bot|chatgpt|person)\b(?!\s+(sofa|size|bed|seat))`,
  String.raw`\b(am\s+i|i'?m|i\s+am)\s+(talking|chatting|speaking|texting)\s+(to|with)\s+(an?\s+)?(real\s+)?(bot|robot|ai|human|person|machine)\b`,
  String.raw`\b(you|u)\s+(are\s+|r\s+)?(not\s+)?(an?\s+)?(real\s+)?(bot|robot|ai|human)\b`, String.raw`\bchat\s?gpt\b`,
  String.raw`(你|您|这|對方|对方)[^。！？\n]{0,6}(机器人|機器人|人工智能|真人|自动回复|自動回覆|\bai\b)`, String.raw`(是|跟|和)(机器人|機器人|真人|ai)(吗|嗎|在)`,
  String.raw`\b(awak|kamu|anda|korang|you|u|ni|ini)\s+(ni\s+|ini\s+)?(bot|robot|ai|manusia|orang\s+(betul|sebenar))\b`, String.raw`\b(bot|robot|ai|manusia)\s+ke\b`,
].join('|'), 'i')
export const asksIfAi = (text: string) => IF_AI.test(text)

/** What only a person may take, where the words leave no doubt. Anything less plain is the AI's to judge. */
const PLAIN: ReadonlyArray<[Hand, RegExp]> = [
  ['angry', /\b(scam\w*|cheat(ed|er|ing)|con\s?man|ridiculous|disappointed|terrible|horrible|lousy|worst|consumer tribunal|kpdn\w*|lawyer|sue you|complain(t|ing)?s?)\b|投诉|投訴|骗子|騙子|骗人|騙人|骗钱|太差|很差|差劲|差勁|垃圾|生气|生氣|气死|氣死|律师|律師|仲裁|\b(tipu|penipu|teruk|aduan|geram|tribunal|saman)\b/i],
  ['haggling', /\b(can|could|boleh|any)\b[^.!?\n]{0,24}\b(cheaper|less(er)?|lower|nego(tiate|tiable)?|reduce)\b(?!\s+(model|one|option|range|series|sofa|mattress|than))|\b(best|last|lowest|final|nett?)\s+price\b|\bnego\b|\b(give|got)\b[^.!?\n]{0,16}\b(extra|more|better)\s+(discount|price)\b|便宜(一)?(点|點|些)(可以|行|得|吗|嗎|啦|吧|卖|賣|给|給)|(算|卖|賣|可以|能)[^。！？\n]{0,4}便宜(一)?(点|點|些)|减价|減價|杀价|殺價|讲价|講價|再少(一)?(点|點|些)|最低(多少|价|價)|\b(boleh|dapat)\s+(kurang|nego)|\bkurang\s?(sikit|lagi)\b|\bharga\s+(last|akhir|terbaik|paling rendah)\b|\d{3,}(?![^.!?\n]*\b(voucher|deposit|instal|booking))[^.!?\n]{0,30}\b(ok|can|boleh)\b[^.!?\n]{0,8}\?|\d{3,}\s*(块|塊|元|令吉)?\s*(可以|行|卖|賣|得)(吗|嗎|不)/i],
  ['came_before', /\b(i|we)('ve| have| had)?\s+(already\s+)?(bought|ordered|purchased|paid|placed)\b(?!\s+(from|at)\s+(other|another))|\bmy\s+(order|sales\s?order|delivery|invoice|deposit|sofa|mattress|bed)\s+(is|was|has|hasn'?t|still|no\b|number|#|come|came|arriv|broke|status)|\b(last\s+(time|week|month)|previously|before this)\b[^.!?\n]{0,40}\b(came|went|visit\w*|showroom|your\s+(shop|store|sales\w*|staff|colleague))\b|\b(came|went|been)\s+to\s+(your|the)\s+(showroom|shop|store)\b|(上次|之前|上个月|上個月|上星期|前几天|前幾天)[^。！？\n]{0,12}(来|來|去|买|買|看|订|訂|门市|門市|销售|銷售|sales)|(来|來|去)过(你们|你們)?(门市|門市|店|展厅|展廳)|已经(买|付|下单|订|給|给)|已經(買|付|下單|訂)|\b(hari\s?tu|sebelum\s+ni|minggu\s+lepas|bulan\s+lepas)\b[^.!?\n]{0,30}\b(datang|pergi|beli|tengok|sales|showroom)\b|\bdah\s+(beli|bayar|order|deposit|datang)\b/i],
]
/** Why this message must go to a person, where code can tell; null where it cannot. */
export function mustHand(text: string): Hand | null {
  if (asksIfAi(text)) return 'asks_if_ai'
  if (asksForPerson(text)) return 'wants_person'
  return PLAIN.find(([, re]) => re.test(text))?.[0] ?? null
}

// ── What code says itself ────────────────────────────────────────────────────

export type Lang = 'en' | 'zh' | 'ms'
const MALAY = /\b(saya|awak|kamu|anda|nak|mahu|boleh|ada|tak|tidak|berapa|harga|dengan|untuk|macam|mana|bila|kenapa|apa|ini|itu|yang|ni|ke|kah|tilam|katil|kedai|hantar|murah|mahal|terima|kasih|encik|cik|puan)\b/gi
/** The language of the customer's latest message that has words in it. */
export function langOf(turns: readonly Turn[]): Lang {
  for (const t of customerWords(turns).reverse()) {
    if (/[㐀-鿿]/.test(t)) return 'zh'
    if (!/[a-z]{2}/i.test(t)) continue
    const words = t.match(/[a-z']+/gi) ?? []
    return (t.match(MALAY) ?? []).length * 3 >= words.length ? 'ms' : 'en'
  }
  return 'en'
}

/** Said when a chat goes to a person and there is nothing of the AI's to send. It promises no time, and says nothing of who or what is writing. */
export const HANDED: Record<Lang, string> = {
  en: 'Let me get a colleague to help you with this. They will reply to you here.',
  zh: '这个我请同事来帮您，同事会在这里回复您。',
  ms: 'Saya minta rakan sekerja saya bantu anda. Mereka akan balas di sini.',
}

// ── No phone, no address ─────────────────────────────────────────────────────

const PRIVATE: ReadonlyArray<[RegExp, string]> = [
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, '(email)'], [/\b\d{6}-?\d{2}-?\d{4}\b/g, '(IC)'], [/(?<![\d,.])(?:\+?6[\s-]?)?0[\s-]?\d{1,2}[\s-]?\d{3,4}[\s-]?\d{3,4}(?![\d,])/g, '(phone)'],
  [/\b(?:no\.?\s*\d+[a-z]?\s*,|lot\s+\d|unit\s+[\w-]*\d|(?:jalan|jln|lorong|lrg|lebuh(?:raya)?|persiaran|taman|tmn|kampung|kg|apartment|condo(?:minium)?|residensi)\b\.?\s+\S)[^\n。！？]*/gi, '(address)'], [/\b\d{5}\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*/g, '(address)'],
]
export const scrub = (s: string) => PRIVATE.reduce((t, [re, to]) => t.replace(re, to), s)
