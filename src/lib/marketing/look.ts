// Marketing's Appearance (Settings › Appearance — Marketing View v2, note 01): the text size (S / M / L / XL), the face
// (Inter, Nunito, IBM Plex Sans) and the density (Compact: the lines of every list stand closer). A page of the new look
// grows whole with the size (LOOK_ZOOM); one still in its former dress takes its letters' size from it (LOOK_SIZES).
// Kept per browser in a cookie (lib/marketing-view.ts MKT_LOOK_COOKIE), so the server draws it as chosen.

export type LookSize = 'S' | 'M' | 'L' | 'XL'
export type LookFont = 'Inter' | 'Nunito' | 'IBM Plex'
export type LookDensity = 'compact' | 'comfortable'

export interface Look {
  size: LookSize
  font: LookFont
  density: LookDensity
}

export const LOOK_SIZES: Readonly<Record<LookSize, number>> = { S: 12, M: 13, L: 14.5, XL: 16 }
export const LOOK_ZOOM: Readonly<Record<LookSize, number>> = { S: 0.93, M: 1, L: 1.08, XL: 1.16 }
export const LOOK_FONTS: readonly LookFont[] = ['Inter', 'Nunito', 'IBM Plex']
/** On a phone (2026-12-27): nothing under the usual size, so that what is pressed keeps its 44px and what is typed in its 16. */
export const PHONE_SIZES: readonly LookSize[] = ['M', 'L', 'XL']
export const phoneLook = (l: Look): Look => (PHONE_SIZES.includes(l.size) ? l : { ...l, size: 'M' })
export const DEFAULT_LOOK: Look = { size: 'M', font: 'Inter', density: 'comfortable' }

const SIZE_KEYS = Object.keys(LOOK_SIZES) as LookSize[]

/** The cookie's value read back — anything it does not know falls back to the default, field by field. */
export function lookFromCookie(value: string | null | undefined): Look {
  if (!value) return DEFAULT_LOOK
  // The server reads it decoded; a browser's document.cookie, still encoded (writeCookie encodes it).
  let raw: unknown
  try {
    raw = JSON.parse(value)
  } catch {
    try {
      raw = JSON.parse(decodeURIComponent(value))
    } catch {
      return DEFAULT_LOOK
    }
  }
  if (!raw || typeof raw !== 'object') return DEFAULT_LOOK
  const r = raw as Record<string, unknown>
  return {
    size: SIZE_KEYS.includes(r.size as LookSize) ? (r.size as LookSize) : DEFAULT_LOOK.size,
    font: LOOK_FONTS.includes(r.font as LookFont) ? (r.font as LookFont) : DEFAULT_LOOK.font,
    density: r.density === 'compact' || r.density === 'comfortable' ? r.density : DEFAULT_LOOK.density,
  }
}

/** What the cookie keeps (lib/hr-view.ts writeCookie encodes it). */
export function lookToCookie(look: Look): string {
  return JSON.stringify(look)
}

const SIZE_WORDS: Readonly<Record<LookSize, string>> = { S: 'small', M: 'medium', L: 'large', XL: 'extra large' }
/** What is chosen, in words: "Inter, medium". */
export const lookWords = (look: Look) => `${look.font === 'IBM Plex' ? 'IBM Plex Sans' : look.font}, ${SIZE_WORDS[look.size]}`
