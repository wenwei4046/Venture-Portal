import type React from 'react'
import { Plus_Jakarta_Sans } from 'next/font/google'

/**
 * The report's face (2026-12-10, the handoff: "Plus Jakarta Sans 700" titles, the same face for the body — the
 * prototype's Google Fonts request, weights 400–800). Only the report loads it: its root hangs `--font-jakarta`,
 * which report.module.css reads.
 */
export const jakarta = Plus_Jakarta_Sans({ subsets: ['latin', 'latin-ext'], weight: ['400', '500', '600', '700', '800'], variable: '--font-jakarta', display: 'swap' })

/**
 * The face's own name alone, then the prototype's list — without next/font's made-up "… Fallback" face, so a glyph
 * the face lacks (→, ↗, ×) falls to system-ui as on the prototype and its line is as tall.
 */
const FACE = jakarta.style.fontFamily.split(',')[0].trim()
export const JAKARTA_VARS = {
  '--font-heading': `${FACE}, "Plus Jakarta Sans", system-ui, sans-serif`,
  '--font-body': `${FACE}, "Plus Jakarta Sans", system-ui, sans-serif`,
} as React.CSSProperties
