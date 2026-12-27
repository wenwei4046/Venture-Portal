export default {
  'src/lib/marketing/performance.ts': [[
`/** \`insights.data\` as { metric: its (first) value }. */
export function metricsOf(v: unknown): Record<string, number> {
  const list = isObj(v) && Array.isArray(v.data) ? v.data.filter(isObj) : []
  return Object.fromEntries(list.flatMap(m => {
    const n = isObj(m.total_value) ? num(m.total_value.value) : Array.isArray(m.values) && isObj(m.values[0]) ? num(m.values[0].value) : null
    return n === null ? [] : [[str(m.name), n]]
  }))
}`,
`/** \`insights.data\` as { metric: its value }. Meta may send one metric twice — a Facebook post's reach over its lifetime, then
 *  day by day (2026-12-24: 239 people, then 0) — and the lifetime's is the post's; else the first. */
export function metricsOf(v: unknown): Record<string, number> {
  const list = isObj(v) && Array.isArray(v.data) ? v.data.filter(isObj) : []
  const out: Record<string, number> = {}
  for (const m of [...list.filter(x => x.period === 'lifetime'), ...list.filter(x => x.period !== 'lifetime')]) {
    const n = isObj(m.total_value) ? num(m.total_value.value) : Array.isArray(m.values) && isObj(m.values[0]) ? num(m.values[0].value) : null
    if (n !== null) out[str(m.name)] ??= n
  }
  return out
}`]],
  'src/lib/marketing/performance-server.ts': [[`key: ['mkt-posts-fb-v4', p.id, from, to]`, `key: ['mkt-posts-fb-v5', p.id, from, to]`]],
  'src/lib/marketing/performance.test.ts': [[
`  it('has a film’s picture from its thumbnail, never the film itself', () => {`,
`  it('takes a post’s lifetime reach, not the day’s that Meta sends beside it', () => {
    const life = { name: 'post_total_media_view_unique', period: 'lifetime', values: [{ value: 239 }] }
    const day = { name: 'post_total_media_view_unique', period: 'day', values: [{ value: 0 }, { value: 0 }] }
    expect(metricsOf({ data: [life, day] })).toEqual({ post_total_media_view_unique: 239 })
    expect(metricsOf({ data: [day, life] })).toEqual({ post_total_media_view_unique: 239 })
    // Instagram's come as one total.
    expect(metricsOf({ data: [{ name: 'reach', period: 'day', total_value: { value: 7 } }] })).toEqual({ reach: 7 })
  })
  it('has a film’s picture from its thumbnail, never the film itself', () => {`]],
}
