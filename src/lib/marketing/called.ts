// How Marketing writes a person's name, on every page. People keeps it in capitals: "NI KER" is Ni Ker, "NUR-AISYAH" Nur-Aisyah.
// One written its own way stays as it is, and so do initials: CK Tan, KL, JJ (the user, 27 Dec 2026: "人名 NI Ker、Yee RU、Wei EN
// 大小写错" — two letters were taken for initials, whatever they were). Pure.

/** Two letters that are said as a word: one after which a vowel comes (NI, RU, WU), the few that begin with one (EN, AH, OO, ER, AL), and the
 * surnames NG and LY. Any others are letters said one by one, and stay as they are typed: CK, KL, JJ, AJ. */
const WORD = /^(?:[B-DF-HJ-NP-TV-Z][AEIOU]|A[HILNUW]|E[EHIKNRUW]|I[KMNP]|O[HIMNORUW]|U[EINY]|NG|LY)$/

/** `joined`: to a longer one, by a hyphen or an apostrophe (AL-AMIN) — no initials. The PIC is nobody's name. */
const word = (w: string, joined: boolean) => (w !== w.toUpperCase() || w === 'PIC' || (w.length < 3 && !joined && !WORD.test(w)) ? w : w[0] + w.slice(1).toLowerCase())

/** What hyphens and apostrophes hold together. After an apostrophe the word goes on — MAS'UD is Mas'ud, SA'ADIAH Sa'adiah —, but for the one
 * letter of O'NEIL and D'CRUZ. */
const joint = (all: string) => {
  const parts = all.split(/(['’‘`-])/)
  const joined = parts.length > 1 && parts.some(p => p.length > 2)
  return parts.map((p, i) => (i % 2 ? p : i && parts[i - 1] !== '-' && parts[i - 2].length > 1 && p === p.toUpperCase() ? p.toLowerCase() : word(p, joined))).join('')
}

export const calledName = (name: string) => name.trim().replace(/\s+/g, ' ').replace(/\p{L}+(?:['’‘`-]\p{L}+)*/gu, joint)
/** "SIA JOSIAH → KHO WEI JIE", the way they are called; days stay as they are. */
export const calledIn = (s: string) => s.split(' → ').map(x => (/\d/.test(x) ? x : calledName(x))).join(' → ')
