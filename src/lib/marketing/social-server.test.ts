import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EMPTY_BOARD } from './board'

// Social Media's posts with the tasks that made them (2026-12-27): the Pages are listed once however many months are read, a
// board that cannot be read takes its tasks away and never the page.

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f }))
vi.mock('next/server', () => ({ after: () => undefined }))
// Nobody the rows are kept for (performance-kept.test.ts): each time they are asked for.
vi.mock('@/lib/auth', () => ({ getUser: async () => null }))
const board = vi.hoisted(() => vi.fn())
const contents = vi.hoisted(() => vi.fn())
vi.mock('./server', () => ({ readBoard: board, readContents: contents }))
const PAGES = [{ id: '11', name: 'Carres', followers: 7, ig: { id: '21', username: 'carres', followers: 3 } }]
const list = vi.hoisted(() => vi.fn())
vi.mock('@/lib/leads/pages-server', () => ({ managedPages: list }))
const months = vi.hoisted(() => [] as [string, string, boolean][])
const URL = 'https://www.facebook.com/11/posts/5'
vi.mock('./performance-server', () => ({
  POSTS_TAGS: { now: 'now', past: 'past' }, waitsUntil: () => 0,
  readPosts: async (pages: unknown, { from, to }: { from: string; to: string }, over: boolean) => {
    if (pages !== PAGES) throw new Error('the list that was read')
    months.push([from, to, over])
    return {
      posts: from === '2026-12-01' ? [{ id: '11_5', channel: 'facebook', page: 'Carres', day: '2026-12-04', text: 'Come and see', kind: 'photo', url: URL, photo: null, views: 9, reach: null, likes: 1, comments: null, shares: 0, saves: null }] : [],
      refused: ['Carres · comments: no'], readAt: from === '2026-12-01' ? 50 : 10,
      gaps: from === '2026-12-01' ? [{ net: 'instagram', of: '@carres', from, to, what: [] }] : [], asked: [{ net: 'facebook', of: 'Carres', at: from === '2026-12-01' ? 50 : 10, late: false }, { net: 'instagram', of: '@carres', at: null, late: false }],
    }
  },
}))
vi.mock('./contents', () => ({ contentPosts: (book: unknown[]) => book }))

const BOARD = {
  ...EMPTY_BOARD, subs: [{ id: 's1', code: 'CAR', name: 'Carres' }], projects: [{ id: 'p1', title: 'Showroom day', trackId: 'TSK-CAR-2612-004', sub: 's1' }],
  dates: [{ project: 'p1', stage: 0, field: 'f', kind: 'post', day: '2026-12-04', pic: false, posted: { at: '', by: '', link: URL } }],
}

beforeEach(() => {
  vi.resetModules()
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  months.length = 0
  list.mockReset().mockResolvedValue(PAGES)
  board.mockReset().mockResolvedValue(BOARD)
  contents.mockReset().mockResolvedValue([])
})
const read = async (from = '2026-11-01') => (await import('./social-server')).readSocial(from, '2026-12-10', '2026-12-10')

describe('readSocial', () => {
  it('reads a month at a time off one list of the Pages, and says when the newest was read and from which day on', async () => {
    const got = await read()
    expect(list).toHaveBeenCalledOnce()
    expect(months).toEqual([['2026-11-01', '2026-11-30', true], ['2026-12-01', '2026-12-10', false]])
    expect(got).toMatchObject({ from: '2026-11-01', readAt: 50, refused: ['Carres · comments: no'], tasksMissing: false, crowds: [{ net: 'facebook', n: 7 }, { net: 'instagram', n: 3 }] })
    expect(got.posts).toMatchObject([{ title: 'Showroom day', track: 'TSK-CAR-2612-004', on: { facebook: { views: 9 } } }])
    // What did not come, by its brand: an Instagram account is its Page's. When it was asked: of the newest month.
    const brand = { code: 'CAR', name: 'Carres' }
    expect(got.gaps).toEqual([{ net: 'instagram', brand, of: '@carres', from: '2026-12-01', to: '2026-12-10', what: [] }])
    expect(got.asked).toEqual([{ net: 'facebook', brand, at: 50, late: false }, { net: 'instagram', brand, at: null, late: false }])
  })
  it('keeps the posts when the board or the contents cannot be read, their tasks unsaid', async () => {
    board.mockRejectedValue(new Error('timeout'))
    const got = await read()
    expect(got.posts).toMatchObject([{ title: 'Come and see', track: null, on: { facebook: { views: 9 } } }])
    expect(got.tasksMissing).toBe(true)
    board.mockResolvedValue(BOARD)
    contents.mockRejectedValue(new Error('timeout'))
    vi.resetModules()
    expect(await read()).toMatchObject({ tasksMissing: true, posts: [{ track: 'TSK-CAR-2612-004' }] })
  })
})
