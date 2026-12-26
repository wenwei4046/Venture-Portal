import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Meta refuses a whole request for one figure its token may not read (2026-12-24, its first real answer to Performance):
// the posts and the figures it does give are kept, and what is missing is said.

vi.mock('server-only', () => ({}))
const kept = vi.hoisted(() => [] as { key: string[]; keep: number; tag: string }[])
/** What the cache holds, by key: kept until a test takes it out. */
const held = vi.hoisted(() => new Map<string, unknown>())
vi.mock('next/cache', () => ({
  unstable_cache: (f: () => Promise<unknown>, key: string[], { revalidate, tags }: { revalidate: number; tags: string[] }) => async () => {
    kept.push({ key, keep: revalidate, tag: tags[0] })
    if (!held.has(key.join())) held.set(key.join(), await f())
    return held.get(key.join())
  },
}))
const PAGES = [
  { id: '11', name: 'Carres', followers: 1, ig: { id: '21', username: 'carres', followers: 1 } },
  { id: '12', name: '2990', followers: 1, ig: null },
]
const tokens = vi.hoisted(() => vi.fn(async (page: string) => `token of ${page}`))
vi.mock('@/lib/messenger/send', () => ({ pageToken: tokens }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
const DEC = { from: '2026-12-01', to: '2026-12-24' }
const NOV = { from: '2026-11-01', to: '2026-11-30' }

const REFUSED = "(#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature. Refer to https://developers.facebook.com/docs/x for details."
const answer = (body: unknown) => ({ json: async () => body }) as Response
const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
  const url = String(input)
  if (url.includes('comments.summary')) return answer({ error: { code: 10, message: REFUSED } })
  if (url.includes('/21/media') && url.includes('insights')) return answer({ data: [{ id: '9' }] })
  if (url.includes('/21/media')) return answer({ data: [{ id: '9', timestamp: '2026-12-10T02:00:00+0000', caption: 'Tour', media_type: 'IMAGE', permalink: 'https://www.instagram.com/p/A/', like_count: 5, comments_count: 1 }] })
  const page = /\/(1[12])\/published_posts/.exec(url)?.[1]
  if (url.includes('insights')) return answer({ data: [{ id: `${page}_1`, insights: { data: [{ name: 'post_media_view', values: [{ value: 90 }] }] } }] })
  if (url.includes('reactions.summary')) return answer({ data: [{ id: `${page}_1`, reactions: { summary: { total_count: 7 } } }] })
  return answer({ data: [{ id: `${page}_1`, created_time: '2026-12-10T02:00:00+0000', message: 'Sofa', permalink_url: `https://www.facebook.com/${page}/posts/1`, status_type: 'added_photos' }] })
})

describe('readPosts', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fetchMock.mockClear()
    tokens.mockClear()
    kept.length = 0
    held.clear()
  })

  it('keeps a Page’s posts, likes and views when its comments are refused, and says so once', async () => {
    const { readPosts } = await import('./performance-server')
    const { posts, refused } = await readPosts(PAGES, DEC, false)
    expect(posts.map(p => [p.page, p.text, p.likes, p.comments, p.shares, p.views])).toEqual([
      ['Carres', 'Sofa', 7, null, 0, 90], ['@carres', 'Tour', 5, 1, null, null], ['2990', 'Sofa', 7, null, 0, 90],
    ])
    expect(refused).toEqual(["Carres, 2990 · comments: (#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature."])
  })

  it('asks for a Page’s token once, however many of its months are read together, and never keeps one', async () => {
    const { readPosts } = await import('./performance-server')
    await Promise.all([readPosts(PAGES, NOV, true), readPosts(PAGES, DEC, false)])
    expect(tokens.mock.calls.map(c => c[0]).sort()).toEqual(['11', '12'])
    expect(JSON.stringify([...held])).not.toContain('token of')
    // Four questions a Page, two an Instagram account, for each of the two months.
    expect(fetchMock).toHaveBeenCalledTimes(20)
  })

  it('keeps a month that is over a day — and asks again after six hours for what was refused of it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T02:00:00Z'))
    const { readPosts } = await import('./performance-server')
    await readPosts(PAGES, DEC, false)
    expect(new Set(kept.map(k => `${k.keep} ${k.tag}`))).toEqual(new Set(['900 mkt-posts-now']))
    kept.length = 0
    await readPosts(PAGES, NOV, true)
    expect(new Set(kept.map(k => `${k.keep} ${k.tag}`))).toEqual(new Set(['86400 mkt-posts-past']))
    // The comments were refused; the permission is given, and six hours on they are asked for again.
    fetchMock.mockClear()
    vi.setSystemTime(new Date('2026-12-24T07:59:00Z'))
    await readPosts(PAGES, NOV, true)
    expect(fetchMock).not.toHaveBeenCalled()
    vi.setSystemTime(new Date('2026-12-24T08:01:00Z'))
    const got = await readPosts(PAGES, NOV, true)
    // The two Pages', whose comments were missing; the Instagram account's month was whole.
    expect(fetchMock).toHaveBeenCalledTimes(8)
    expect(got.readAt).toBe(Date.parse('2026-12-24T02:00:00Z'))
  })

  it('names a Page whose posts themselves are refused, and still shows the others', async () => {
    fetchMock.mockImplementation(async input => {
      const url = String(input)
      if (url.includes('/12/published_posts')) return answer({ error: { code: 10, message: REFUSED } })
      return answer({ data: [] })
    })
    const { readPosts } = await import('./performance-server')
    expect(await readPosts(PAGES, DEC, false)).toMatchObject({
      posts: [], refused: ["2990: (#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature."],
    })
  })

  it('says why there are none at all', async () => {
    const { readPosts } = await import('./performance-server')
    expect(await readPosts(null, DEC, false)).toEqual({ posts: [], refused: ['Meta did not list the Pages.'], readAt: null })
    vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
    expect((await readPosts(PAGES, DEC, false)).refused).toEqual(['Meta is not connected on this server.'])
  })
})
