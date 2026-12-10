import type { CSSProperties } from 'react'

// The prototype writes every style inline as a CSS string. The report keeps
// them as they are written there (one place to compare against the design),
// turned into React's style objects once and cached.

const cache = new Map<string, CSSProperties>()

export function css(text: string): CSSProperties {
  const hit = cache.get(text)
  if (hit) return hit
  const out: Record<string, string> = {}
  for (const part of text.split(';')) {
    const i = part.indexOf(':')
    if (i < 0) continue
    const prop = part.slice(0, i).trim()
    const value = part.slice(i + 1).trim()
    if (!prop || !value) continue
    const key = prop.startsWith('--') ? prop : prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    out[key] = value
  }
  cache.set(text, out as CSSProperties)
  return out as CSSProperties
}
