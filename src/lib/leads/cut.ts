/** The first `max` characters, never half an emoji: Postgres refuses the whole delivery for one half (2026-12-30). */
export function cutText(text: string, max: number): string {
  return text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '')
}
