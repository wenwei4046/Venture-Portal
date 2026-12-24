import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Meta refuses a whole request for one figure its token may not read (2026-12-24, its first real answer to Performance):
// the posts and the figures it does give are kept, and what is missing is said.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f }))
vi.mock('@/lib/leads/pages-server', () => ({
  managedPages: async () => [
    { id: '11', name: 'Carres', followers: 1, ig: { id: '21', username: 'carres', followers: 1 } },
    { id: '12', name: '2990', followers: 1, ig: null },
  ],
}))
vi.mock('@/lib/messenger/send', () => ({ pageToken: async () => 'page-token' }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))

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
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fetchMock.mockClear()
  })

  it('keeps a Page’s posts, likes and views when its comments are refused, and says so once', async () => {
    const { readPosts } = await import('./performance-server')
    const { posts, refused } = await readPosts('2026-12-01', '2026-12-24')
    expect(posts.map(p => [p.page, p.text, p.likes, p.comments, p.shares, p.views])).toEqual([
      ['Carres', 'Sofa', 7, null, 0, 90], ['@carres', 'Tour', 5, 1, null, null], ['2990', 'Sofa', 7, null, 0, 90],
    ])
    expect(refused).toEqual(["Carres, 2990 · comments: (#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature."])
  })

  it('names a Page whose posts themselves are refused, and still shows the others', async () => {
    fetchMock.mockImplementation(async input => {
      const url = String(input)
      if (url.includes('/12/published_posts')) return answer({ error: { code: 10, message: REFUSED } })
      return answer({ data: [] })
    })
    const { readPosts } = await import('./performance-server')
    expect(await readPosts('2026-12-01', '2026-12-24')).toEqual({
      posts: [], refused: ["2990: (#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature."],
    })
  })
})
