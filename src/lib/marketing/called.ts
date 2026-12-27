// How Marketing writes a person's name, on every page. People keeps it in capitals: "NI KER" is Ni Ker, "NUR-AISYAH" Nur-Aisyah.
// One written its own way stays as it is, and so do initials: CK Tan, KL, JJ (the user, 27 Dec 2026: "人名 NI Ker、Yee RU、Wei EN
// 大小写错" — two letters were taken for initials, whatever they were). Pure.

/** Two letters that are said as a word: one after which a vowel comes (NI, RU, WU), the few that begin with one (EN, AH, OO, ER), and the
 * surname NG. Any others are letters said one by one, and stay as they are typed: CK, KL, JJ, AJ. */
const WORD = /^(?:[B-DF-HJ-NP-TV-Z][AEIOU]|A[HINUW]|E[EHIKNRUW]|I[KMNP]|O[HIMNORUW]|U[INY]|NG)$/

const word = (w: string) => (w !== w.toUpperCase() || (w.length < 3 && !WORD.test(w)) ? w : w[0] + w.slice(1).toLowerCase())

export const calledName = (name: string) => name.trim().replace(/\s+/g, ' ').replace(/\p{L}+/gu, word)
