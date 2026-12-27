import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { asked, forgetAll, held, letGo } from '@/test/next-cache'

// Meta refuses a whole request for one figure its token may not read (2026-12-24, its first real answer to Performance):
// the posts and the figures it does give are kept, and what is missing is said. What it is too busy to give is another thing
// (27 Dec 2026): the last whole answer stands, or it is said whose part is missing.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => import('@/test/next-cache'))
/** What was kept of the months themselves: the tag and the seconds. */
const kept = () => new Set(asked.flatMap(a => (a.tag ? [`${a.keep} ${a.tag}`] : [])))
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
    vi.resetModules()
    forgetAll()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('META_SYSTEM_USER_TOKEN', 'system')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    fetchMock.mockClear()
    tokens.mockClear()
  })

  // The list of the Pages, then their posts: 8 and 15 seconds, and a closed month asked again 15 more.
  it('waits for Meta once over the list of the Pages and their posts, not for each of them', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] })
    vi.setSystemTime(new Date('2026-12-24T04:00:00Z'))
    vi.doMock('./server', () => ({ readBoard: async () => { throw new Error('no') }, readContents: async () => { throw new Error('no') } }))
    vi.doMock('@/lib/auth', () => ({ getUser: async () => null }))
    vi.doMock('@/lib/leads/pages-server', () => ({ managedPages: () => new Promise(done => setTimeout(() => done(PAGES), 7_000)) }))
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => undefined)))
    const { readSocial } = await import('./social-server')
    let after = 0
    const from = Date.now()
    void readSocial('2026-11-01', '2026-12-24', '2026-12-24').then(() => { after = Date.now() - from })
    for (let i = 0; i < 60 && !after; i++) await vi.advanceTimersByTimeAsync(500)
    expect([after > 7_000, after <= 15_500]).toEqual([true, true])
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
    expect(kept()).toEqual(new Set(['900 mkt-posts-now']))
    asked.length = 0
    await readPosts(PAGES, NOV, true)
    expect(kept()).toEqual(new Set(['86400 mkt-posts-past']))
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

  // His own case, 27 Dec, 16:45 – 17:17: *Read again* while Meta was busy, and the views fell from 55,892 to 15,246.
  describe('while Meta is busy', () => {
    const BUSY = { error: { code: 80002, message: '(#80002) There have been too many calls to this Instagram account.' } }
    const WHY = 'Meta says it is busy — try again in a few minutes.'
    let busy = false
    const at = (time: string, day = '2026-12-24') => vi.setSystemTime(new Date(`${day}T${time}:00+08:00`))
    const views = (l: { views: number | null }[]) => l.reduce((t, p) => t + (p.views ?? 0), 0)
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] })
      at('16:45')
      busy = false
      fetchMock.mockImplementation(async input => {
        const url = String(input)
        const day = '2026-12-10T02:00:00+0000'
        if (url.includes('/21/media')) {
          if (busy && url.includes('insights')) return answer(BUSY)
          return answer({ data: [url.includes('insights') ? { id: '9', insights: { data: [{ name: 'views', values: [{ value: 40646 }] }] } } : { id: '9', timestamp: day, caption: 'Tour', media_type: 'IMAGE', permalink: 'https://www.instagram.com/p/A/', like_count: 5, comments_count: 1 }] })
        }
        const page = /\/(1[12])\/published_posts/.exec(url)?.[1]
        if (url.includes('insights')) return answer({ data: [{ id: `${page}_1`, insights: { data: [{ name: 'post_media_view', values: [{ value: 7623 }] }] } }] })
        return answer({ data: [{ id: `${page}_1`, created_time: day, message: 'Sofa', permalink_url: `https://www.facebook.com/${page}/posts/1` }] })
      })
    })
    it('the last whole answer of that account stands, of the hour it is of; the others are of now', async () => {
      const { readPosts, POSTS_TAGS } = await import('./performance-server')
      expect(views((await readPosts(PAGES, DEC, false)).posts)).toBe(55892)
      at('16:55')
      busy = true
      letGo(POSTS_TAGS.now)
      const got = await readPosts(PAGES, DEC, false)
      expect([views(got.posts), got.gaps, got.refused]).toEqual([55892, [], [`@carres: ${WHY}`]])
      expect(got.asked.map(a => [a.of, a.late, new Date(a.at!).toISOString().slice(11, 16)])).toEqual([['Carres', false, '08:55'], ['@carres', true, '08:45'], ['2990', false, '08:55']])
      expect(got.readAt).toBe(Date.parse('2026-12-24T16:45:00+08:00'))
    })
    it('with none kept from before, what came stands and is not kept: whose views are missing is said', async () => {
      busy = true
      const { readPosts } = await import('./performance-server')
      const got = await readPosts(PAGES, DEC, false)
      expect([views(got.posts), got.gaps]).toEqual([15246, [{ net: 'instagram', of: '@carres', from: DEC.from, to: DEC.to, what: ['views', 'reach', 'shares', 'saves'] }]])
      expect(got.refused).toEqual([`@carres · views, reach, shares, saves: ${WHY}`])
      expect([...held.keys()].filter(k => k.includes('mkt-posts-ig'))).toEqual([])
      // A minute later it is asked again, and this time it is whole.
      busy = false
      at('16:47')
      expect(await readPosts(PAGES, DEC, false)).toMatchObject({ gaps: [], refused: [] })
    })
    it('a month that is over stands as it was given whole, and nothing is said', async () => {
      const { readPosts, POSTS_TAGS } = await import('./performance-server')
      await readPosts(PAGES, NOV, true)
      busy = true
      letGo(POSTS_TAGS.past)
      const got = await readPosts(PAGES, NOV, true)
      expect([views(got.posts), got.gaps, got.refused]).toEqual([55892, [], []])
    })
    it('the morning after, yesterday’s stand to yesterday: today is missing', async () => {
      const { readPosts } = await import('./performance-server')
      await readPosts(PAGES, DEC, false)
      at('09:00', '2026-12-25')
      busy = true
      const got = await readPosts(PAGES, { from: DEC.from, to: '2026-12-25' }, false)
      expect(views(got.posts)).toBe(55892)
      expect(got.gaps).toEqual([{ net: 'instagram', of: '@carres', from: '2026-12-25', to: '2026-12-25', what: [] }])
    })
  })

  it('names a Page whose posts themselves are refused, and still shows the others', async () => {
    fetchMock.mockImplementation(async input => {
      const url = String(input)
      if (url.includes('/12/published_posts')) return answer({ error: { code: 10, message: REFUSED } })
      return answer({ data: [] })
    })
    const { readPosts } = await import('./performance-server')
    expect(await readPosts(PAGES, DEC, false)).toMatchObject({
      posts: [], gaps: [{ net: 'facebook', of: '2990', from: DEC.from, to: DEC.to, what: [] }], refused: ["2990: (#10) This endpoint requires the 'pages_read_user_content' permission or the 'Page Public Content Access' feature."],
    })
  })

  it('says why there are none at all', async () => {
    const { readPosts } = await import('./performance-server')
    const nobody = ['facebook', 'instagram'].map(net => ({ net, of: '', ...DEC, what: [] }))
    expect(await readPosts(null, DEC, false)).toEqual({ posts: [], refused: ['Meta did not list the Pages.'], gaps: nobody, asked: [], readAt: null })
    vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
    expect((await readPosts(PAGES, DEC, false)).refused).toEqual(['Meta is not connected on this server.'])
  })
})
