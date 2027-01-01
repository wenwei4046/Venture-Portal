// Why, said aloud on a showroom's link (2027-01-01, mig 20270101210000): a minute at most, one a reason, sent once the visit is saved. The database and the
// bucket hold the same rules. Pure, tested in voice.test.ts.

export const VOICE_BUCKET = 'showroom-voice'
export const VOICE_SECONDS = 60
export const VOICE_BYTES = 3 * 1024 * 1024
/** What a phone records as (the CRM's shared/voice.ts), and what its file is called by. */
export const VOICE_KINDS: Readonly<Record<string, string>> = { 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/ogg': 'ogg', 'audio/webm': 'webm' }
export const VOICE_PATH = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(m4a|aac|ogg|webm)$/

/** Sound as those four begin: MP4's box, WebM's and Ogg's own marks, a frame of AAC. */
export function isSound(b: Uint8Array): boolean {
  const word = (at: number, w: string) => [...w].every((c, i) => b[at + i] === c.charCodeAt(0))
  return word(4, 'ftyp') || word(0, 'OggS') || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) || (b[0] === 0xff && (b[1] & 0xf6) === 0xf0)
}
