import { describe, expect, it } from 'vitest'
import { firstKnown, joinPosts, NET_KEYS, ofPost, postsIn, rateOf, short, sortPosts, sumPosts, type PostRead } from './social'

// Performance › Social Media (2026-12-27): a post counted on each platform it stands on; what Meta does not give is not
// known, never 0. Every figure here is made up.

const CAR = { code: 'CAR', name: 'Carres' }
const read = (id: string, over: Partial<PostRead> = {}): PostRead => ({
  id, net: 'facebook', page: 'Carres', brand: CAR, day: '2026-12-10', title: 'Corner sofa tour', text: 'Corner sofa tour', kind: 'photo', url: `https://www.facebook.com/1/posts/${id}`, photo: null, track: null, code: null, read: true,
  views: 100, reach: 80, likes: 8, comments: 1, shares: 1, saves: null, ...over,
})
const DEC = { from: '2026-12-01', to: '2026-12-31' }

describe('one post on two platforms', () => {
  it('is one: the same words, the same brand, within a day', () => {
    const [one, ...rest] = joinPosts([read('1'), read('2', { net: 'instagram', page: '@carres', day: '2026-12-11', kind: 'reel', photo: 'https://x/p.jpg', track: 'TSK-CAR-2612-001', title: 'Raya sofa', views: 300, likes: 20, comments: 0, shares: 0, saves: 5 })])
    expect(rest).toEqual([])
    expect(one).toMatchObject({ day: '2026-12-10', title: 'Raya sofa', kind: 'reel', photo: 'https://x/p.jpg', track: 'TSK-CAR-2612-001', on: { facebook: { views: 100 }, instagram: { views: 300 } } })
    expect([ofPost(one, 'views', NET_KEYS), ofPost(one, 'views', ['instagram']), ofPost(one, 'eng', NET_KEYS)]).toEqual([400, 300, 35])
  })
  it('is two when the words, the brand, the days or the platform say so', () => {
    const two = (over: Partial<PostRead>) => joinPosts([read('1'), read('2', { net: 'instagram', ...over })]).length
    expect([two({}), two({ text: 'Another sofa' }), two({ brand: { code: '2990', name: '2990 Home' } }), two({ day: '2026-12-14' }), two({ net: 'facebook' }), two({ text: '' })]).toEqual([1, 2, 2, 2, 2, 2])
  })
  it('stands alone when only the portal knows it, with its link', () => {
    const [p] = joinPosts([read('u', { net: null, read: false, url: 'https://www.tiktok.com/@c/video/1', views: null, likes: null, track: 'TSK-1' })])
    expect([p.on, p.link, ofPost(p, 'views', NET_KEYS), ofPost(p, 'posts', NET_KEYS)]).toEqual([{}, 'https://www.tiktok.com/@c/video/1', null, 1])
  })
})

describe('what is not given', () => {
  it('is not known, and never read as nought', () => {
    const quiet = joinPosts([read('1', { views: null, likes: null, comments: null })])
    expect([sumPosts(quiet, 'views', NET_KEYS), sumPosts(quiet, 'eng', NET_KEYS), rateOf(quiet, NET_KEYS)]).toEqual([null, null, null])
    expect(firstKnown(quiet)).toBe('posts')
  })
  it('counts engagement once the likes are known, the rate only where both are', () => {
    const l = joinPosts([read('1'), read('2', { text: 'Other', views: null, likes: 50, comments: null })])
    expect([sumPosts(l, 'eng', NET_KEYS), rateOf(l, NET_KEYS), firstKnown(l)]).toEqual([61, 0.1, 'views'])
    expect(firstKnown(l.slice(1))).toBe('eng')
  })
})

describe('the posts asked for', () => {
  const l = joinPosts([read('1'), read('2', { text: 'Bed', title: 'Bed week', kind: 'reel', views: 900, day: '2026-12-12' }), read('3', { text: 'Old', title: 'Old', day: '2026-11-30' }), read('4', { text: 'Home', title: 'Home', brand: { code: '2990', name: '2990 Home' }, net: 'instagram', views: null })])
  const ids = (x: object) => postsIn(l, { days: DEC, nets: NET_KEYS, ...x }).map(p => p.id)
  it('are those of the days, the brand, the platform and the words', () => {
    expect([ids({}), ids({ brand: 'CAR' }), ids({ nets: ['instagram'] }), ids({ q: 'reel' }), ids({ q: 'bed WEEK' })]).toEqual([['1', '4', '2'], ['1', '2'], ['4'], ['2'], ['2']])
  })
  it('stand by a figure, one it is not known of last', () => {
    const all = postsIn(l, { days: DEC, nets: NET_KEYS })
    expect([sortPosts(all, 'views', NET_KEYS), sortPosts(all, 'day', NET_KEYS)].map(x => x.map(p => p.id))).toEqual([['2', '1', '4'], ['2', '1', '4']])
  })
})

it('says a number short, over a bar', () => {
  expect([short(9), short(1240), short(10241), short(1_250_000)]).toEqual(['9', '1.2K', '10K', '1.3M'])
})
