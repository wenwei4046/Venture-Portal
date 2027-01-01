// Lead View › AI Agent, a customer's photo as a file (2027-01-02, PR 5 of its plan): what Claude takes, told by what is in the file and not by what
// it is called. Pure.

export interface Picture { mime: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp'; /** base64 */ data: string }
/** Claude takes ten megabytes written as base64; a photo from Messenger is a fraction of one. */
export const PICTURE_MAX = 7_000_000

/** What the first bytes say it is; null for a kind Claude does not read, as an iPhone's HEIC. */
function kindOf(b: Uint8Array): Picture['mime'] | null {
  const at = (i: number, ...want: number[]) => want.every((x, n) => b[i + n] === x)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif'
  return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50) ? 'image/webp' : null
}
/** A file as Claude takes it, or null where it cannot be looked at. */
export function pictureOf(file: Uint8Array | string): Picture | null {
  const bytes = typeof file === 'string' ? Buffer.from(file, 'base64') : file, mime = kindOf(bytes)
  return mime && bytes.length <= PICTURE_MAX ? { mime, data: Buffer.from(bytes).toString('base64') } : null
}
