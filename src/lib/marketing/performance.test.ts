import { describe, expect, it } from 'vitest'
import { contentPosts, contentsFromRow, taskContentsFromRow } from './contents'
import { facebookPost, instagramPost, metricsOf, monthRange, postKeys, postRows, refusalLines } from './performance'

// Performance (2026-12-24): Meta's posts read into rows, a post known by its link. What they add up to: social.test.ts.

const fb = (id: string, over = {}) => facebookPost({
  id: `946_${id}`, created_time: '2026-12-10T17:30:00+0000', message: '\nRaya sofa\nNow', permalink_url: `https://www.facebook.com/946/posts/${id}`, status_type: 'added_photos',
  reactions: { data: [], summary: { total_count: 12 } }, comments: { data: [], summary: { total_count: 3 } }, ...over,
}, 'Carres', metricsOf({ data: [{ name: 'post_media_view', values: [{ value: 900 }] }, { name: 'post_total_media_view_unique', values: [{ value: 700 }] }] }))!

describe('posts', () => {
  it('reads Facebook and Instagram, on the office’s day', () => {
    expect(fb('55')).toMatchObject({ day: '2026-12-11', text: 'Raya sofa', kind: 'photo', photo: null, views: 900, reach: 700, likes: 12, comments: 3, shares: 0, saves: null })
    const ig = instagramPost({ id: '9', timestamp: '2026-12-10T02:00:00+0000', caption: 'Hi', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://www.instagram.com/reel/AbC/', like_count: 5, comments_count: 0 }, '@carres')!
    expect([ig.kind, ig.views, ig.likes, ig.comments]).toEqual(['reel', null, 5, 0])
    expect(facebookPost({ id: '1_2' }, 'x')).toBeNull()
  })
  it('takes a post’s lifetime reach, not the day’s that Meta sends beside it', () => {
    const life = { name: 'post_total_media_view_unique', period: 'lifetime', values: [{ value: 239 }] }
    const day = { name: 'post_total_media_view_unique', period: 'day', values: [{ value: 0 }, { value: 0 }] }
    expect(metricsOf({ data: [life, day] })).toEqual({ post_total_media_view_unique: 239 })
    expect(metricsOf({ data: [day, life] })).toEqual({ post_total_media_view_unique: 239 })
    // Instagram's come as one total.
    expect(metricsOf({ data: [{ name: 'reach', period: 'day', total_value: { value: 7 } }] })).toEqual({ reach: 7 })
  })
  it('has a film’s picture from its thumbnail, never the film itself', () => {
    const at = { id: '9', timestamp: '2026-12-10T02:00:00+0000', permalink: 'https://www.instagram.com/p/A/', media_url: 'https://x.cdninstagram.com/a.mp4' }
    expect(instagramPost({ ...at, media_type: 'VIDEO', thumbnail_url: 'https://x.cdninstagram.com/t.jpg' }, '@c')!.photo).toBe('https://x.cdninstagram.com/t.jpg')
    expect(instagramPost({ ...at, media_type: 'VIDEO' }, '@c')!.photo).toBeNull()
    expect([instagramPost({ ...at, media_type: 'IMAGE' }, '@c')!.photo, fb('55', { full_picture: 'https://x.fbcdn.net/p.jpg' }).photo]).toEqual(['https://x.cdninstagram.com/a.mp4', 'https://x.fbcdn.net/p.jpg'])
  })
  it('leaves what Meta refused unknown', () => {
    const quiet = fb('55', { reactions: undefined, comments: undefined, shares: { count: 2 } })
    expect([quiet.likes, quiet.comments, quiet.shares]).toEqual([null, null, 2])
    // Nobody shared it: 0, not unknown.
    expect(fb('55', { reactions: undefined }).shares).toBe(0)
  })
  it('says a refusal once, for everybody it holds for, without Meta’s links', () => {
    const why = "(#10) This endpoint requires the 'pages_read_user_content' permission. Refer to https://developers.facebook.com/docs/a and https://developers.facebook.com/docs/b for details."
    expect(refusalLines([
      { who: '2990', what: 'likes', why }, { who: '2990', what: 'comments', why }, { who: '2990', what: 'views, reach', why: 'No.' },
      { who: 'Carres', what: 'likes', why }, { who: 'Carres', what: 'comments', why }, { who: '@carres', what: '', why: 'Meta did not answer.' },
    ])).toEqual([
      "2990, Carres · likes, comments: (#10) This endpoint requires the 'pages_read_user_content' permission.",
      '2990 · views, reach: No.',
      '@carres: Meta did not answer.',
    ])
    expect(refusalLines([])).toEqual([])
  })
  it('knows a post by its link, however it was copied', () => {
    expect(postKeys('https://instagram.com/reel/AbC?igsh=1')).toEqual(['ig:AbC'])
    expect(postKeys('https://www.instagram.com/p/AbC/')).toEqual(['ig:AbC'])
    expect(postKeys('https://m.facebook.com/story.php?story_fbid=55&id=946')).toEqual(['fb:55'])
    expect(postKeys('https://www.facebook.com/Carres/posts/raya-sofa/55/')).toEqual(['fb:55'])
    expect(postKeys('https://www.facebook.com/reel/77')).toEqual(['fb:77'])
    expect(postKeys('https://www.facebook.com/share/p/xyz')).toEqual([])
    expect(postKeys('not a link')).toEqual([])
  })
  it('puts the task on Meta’s post, and keeps the portal’s own that Meta did not give', () => {
    const known = [
      { url: 'https://m.facebook.com/story.php?story_fbid=55&id=946', day: '2026-12-11', title: 'Raya reel', track: 'TSK-CAR-2612-001', code: null, brand: 'Carres' },
      { url: 'https://www.facebook.com/946/posts/55', day: '2026-12-11', title: 'Raya content', track: null, code: 'SOC-0001', brand: 'Carres' },
      { url: 'https://www.tiktok.com/@c/video/1', day: '2026-12-09', title: 'TikTok', track: 'TSK-CAR-2612-002', code: null, brand: 'Carres' },
      { url: 'https://www.tiktok.com/@c/video/2', day: '2026-11-09', title: 'Last month', track: null, code: null, brand: 'Carres' },
    ]
    const rows = postRows([fb('55'), fb('56')], known, '2026-12-01', '2026-12-31')
    expect(rows.map(r => [r.title, r.track, r.read])).toEqual([['Raya reel', 'TSK-CAR-2612-001', true], ['Raya sofa', null, true], ['TikTok', 'TSK-CAR-2612-002', false]])
    expect([rows[2].net, rows[2].likes]).toEqual([null, null])
  })
  it('knows whose a Page is by its name — an Instagram account by its Page’s', () => {
    const rows = postRows([fb('55'), { ...fb('56'), channel: 'instagram', page: '@sleepwell.my' }], [], '2026-12-01', '2026-12-31', new Map([['@sleepwell.my', 'Carres Kelana Jaya']]))
    expect(rows.map(r => [r.net, r.brand.code])).toEqual([['facebook', 'CAR'], ['instagram', 'CAR']])
  })
})

describe('the month', () => {
  it('ends today while it is on, and never starts after it', () => {
    expect(monthRange('2026-12', '2026-12-24')).toEqual({ month: '2026-12', from: '2026-12-01', to: '2026-12-24' })
    expect(monthRange('2026-11', '2026-12-24')).toEqual({ month: '2026-11', from: '2026-11-01', to: '2026-11-30' })
    expect(monthRange('2027-01', '2026-12-24').month).toBe('2026-12')
    expect(monthRange('x', '2026-12-24').month).toBe('2026-12')
  })
})

describe('contents and their tasks', () => {
  const book = contentsFromRow({ subs: [{ id: 's', name: 'Carres' }], contents: [{ id: 'c', no: 3, kind: 'social', title: 'Raya', sub: 's', stage: 'Ready to Publish', status: 'Published', postLink: 'https://x.my/1', liveAt: '2026-12-10T17:30:00Z', made: '2026-12-01',
    tasks: [{ id: 't', track: 'TSK-1', title: 'Make it', status: 'active', cur: 2, stages: 7, stage: 'Edit' }, { id: 'u', track: 'TSK-2', title: 'Old', status: 'done', cur: 6, stages: 7, stage: 'Post' }] }] })
  it('says each task’s stage', () => expect(book.contents[0].tasks.map(t => t.at)).toEqual(['3 of 7 · Edit', '']))
  it('gives Performance the ones that are out', () => expect(contentPosts(book, () => '2026-12-11')).toEqual([{ url: 'https://x.my/1', day: '2026-12-11', title: 'Raya', track: 'TSK-1', code: 'SOC-0003', brand: 'Carres' }]))
  it('reads a task’s own', () => expect(taskContentsFromRow([{ id: 'c', no: 3, kind: 'social', title: 'Raya', stage: 'Planning', status: 'Not Scheduled', postLink: 'javascript:1' }, { id: 'd' }]))
    .toEqual([{ id: 'c', code: 'SOC-0003', title: 'Raya', overall: 'Planning', day: '', postLink: '' }]))
})
