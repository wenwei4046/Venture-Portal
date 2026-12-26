import { describe, expect, it } from 'vitest'
import { adDayRows, adListRows, adName, adSum, cheapest, countsAs, each, feedDay, feedOf, fewIn, shortPlace, slimFeed } from './ads-feed'

// The ads as Performance shows them, made of Meta's own rows (2026-12-27). Every name and figure here is made up.

const SPAN = { from: '2026-12-01', to: '2026-12-20' }
const OUTLETS = { kj: { name: 'Kelana Jaya', brand: { code: 'CAR', name: 'Carres' } } }
const insight = (ad: string, day: string, spend: string, over: Record<string, unknown> = {}) => ({
  ad_id: ad, ad_name: `Ad ${ad}`, adset_id: 's1', adset_name: 'Set one', campaign_id: 'c1', campaign_name: 'Sofa push', date_start: day, spend, impressions: '1000', inline_link_clicks: '20', actions: [], ...over,
})
const did = (type: string, value: string) => ({ action_type: type, value })
const CHAT = 'onsite_conversion.messaging_conversation_started_7d'
const listed = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: `Ad ${id}`, effective_status: 'ACTIVE', created_time: '2026-11-03T10:00:00+0000', adset: { id: 's1', name: 'Set one', effective_status: 'ACTIVE', daily_budget: '4500', optimization_goal: 'CONVERSATIONS' },
  campaign: { id: 'c1', name: 'Sofa push', effective_status: 'ACTIVE' }, creative: { thumbnail_url: 'https://scontent.xx.fbcdn.net/t.jpg', effective_object_story_id: '11_22' }, ...over,
})
const NOW = Date.parse('2026-12-20T07:00:00Z')
const feed = (days: unknown[], list: unknown[] | null = null) => feedOf(SPAN, { outlets: OUTLETS, sst: 0.08, readAt: NOW, now: NOW }, [{ id: '7', name: 'Carres KJ', outlet: 'kj', days: adDayRows(days), list: list && adListRows(list) }], [])

describe('the ads as Meta gives them', () => {
  it('makes each ad its days, with what it is and whether it runs', () => {
    const got = feed([insight('1', '2026-12-02', '10.10', { actions: [did(CHAT, '2'), did('video_view', '300')] }), insight('1', '2026-12-01', '5')], [listed('1')])
    expect(got.ads).toEqual([{
      id: '1', name: 'Ad 1', set: 's1', camp: 'c1', outlet: 'kj', account: '7', as: 'lead', goal: 'chat', kind: 'photo', slides: 0, photo: 'https://scontent.xx.fbcdn.net/t.jpg', on: true, since: '2026-11-03', url: 'https://www.facebook.com/11_22',
      days: [[0, 5, 0, 1000, 20, 0], [1, 10.1, 2, 1000, 20, 300]],
    }])
    expect([got.accounts, got.sets, got.camps]).toEqual([{ 7: 'Carres KJ' }, { s1: { name: 'Set one', budget: 45, on: true, over: false } }, { c1: { name: 'Sofa push', budget: null, on: true, over: false } }])
    expect(feedDay(got, 1)).toBe('2026-12-02')
  })
  it('counts a form once, whichever of its names it goes by, and never beside the chats', () => {
    const forms = [did('lead', '3'), did('onsite_conversion.lead_grouped', '3'), did(CHAT, '1')]
    const got = feed([insight('1', '2026-12-02', '9', { actions: forms })], [listed('1', { adset: { id: 's1', name: 'Set one', effective_status: 'ACTIVE', optimization_goal: 'LEAD_GENERATION' } })])
    expect([got.ads[0].goal, got.ads[0].days[0][2]]).toEqual(['lead', 3])
    // Meta did not list it: what it brought most of says what it is for.
    expect(feed([insight('1', '2026-12-02', '9', { actions: forms })]).ads[0]).toMatchObject({ goal: 'lead', on: null, photo: null })
  })
  it('says what its campaign counts as: Lead Gen, Branding, or in no total', () => {
    const at = (name: string) => feed([insight('1', '2026-12-02', '9', { campaign_name: name })]).ads[0].as
    expect([at('Sofa push'), at('[BA] Page likes'), at('Moonbeam PNG two')]).toEqual(['lead', 'brand', 'out'])
  })
  it('leaves hiring out as Lead Gen OS does: "HR Recruitment", as whole words', () => {
    expect(['HR Recruitment, spring', 'May hr  recruitment', '[CT] HR Recruitment'].map(countsAs)).toEqual(['out', 'out', 'out'])
    expect(['Recruitment of sofas', 'THR Recruitments', 'HR'].map(countsAs)).toEqual(['lead', 'lead', 'lead'])
  })
  it('knows one whose days are over, which Meta still calls active: its ad set’s end, or its campaign’s', () => {
    const past = '2026-12-19T23:59:59+0800'
    const got = feed([insight('1', '2026-12-02', '9'), insight('2', '2026-12-02', '9', { adset_id: 's2' })], [
      listed('1', { adset: { id: 's1', name: 'Set one', effective_status: 'ACTIVE', daily_budget: '4500', end_time: past } }),
      listed('2', { adset: { id: 's2', name: 'Set two', effective_status: 'ACTIVE', end_time: '2026-12-31T23:59:59+0800' }, campaign: { id: 'c1', name: 'Sofa push', effective_status: 'ACTIVE', stop_time: '1970-01-01T07:59:59+0800' } }),
      listed('3', { adset: { id: 's3', name: 'Set three', effective_status: 'ACTIVE' }, campaign: { id: 'c2', name: 'Old', effective_status: 'ACTIVE', stop_time: past } }),
    ])
    // The third is over and cost nothing in these days: it says nothing.
    expect(got.ads.map(a => [a.id, a.on])).toEqual([['1', false], ['2', true]])
    expect([got.sets.s1, got.sets.s2]).toEqual([{ name: 'Set one', budget: 45, on: false, over: true }, { name: 'Set two', budget: null, on: true, over: false }])
    expect(got.camps.c1.over).toBe(false)
  })
  it('says which ad accounts Meta did not list, for the outlet each is of', () => {
    expect([feed([insight('1', '2026-12-02', '9')]).unlisted, feed([], []).unlisted]).toEqual([[{ outlet: 'kj', account: 'Carres KJ' }], []])
  })
  it('keeps one that runs and cost nothing yet, and leaves one that did neither out', () => {
    const got = feed([insight('1', '2026-12-02', '9')], [listed('1', { effective_status: 'PAUSED' }), listed('2'), listed('3', { effective_status: 'PAUSED' })])
    expect(got.ads.map(a => [a.id, a.on, a.days.length])).toEqual([['1', false, 1], ['2', true, 0]])
    // Every ad that runs is listed: one that is not does not run.
    expect(feed([insight('9', '2026-12-02', '9')], [listed('1')]).ads.find(a => a.id === '9')?.on).toBe(false)
  })
  it('knows a film and a carousel, and takes no picture from elsewhere', () => {
    const [film, deck, odd] = adListRows([
      listed('1', { creative: { video_id: '5', thumbnail_url: 'https://scontent.xx.fbcdn.net/v.jpg' } }),
      listed('2', { creative: { object_story_spec: { link_data: { child_attachments: [{}, {}, {}] } } } }),
      listed('3', { creative: { thumbnail_url: 'https://evil.example/fbcdn.net/x.jpg', instagram_permalink_url: 'javascript:1' } }),
    ])
    expect([film.kind, deck.kind, deck.slides, odd.photo, odd.url]).toEqual(['video', 'deck', 3, null, null])
  })
  it('leaves days outside the span and rows that are none out', () => {
    expect(feed([insight('1', '2026-11-30', '9'), insight('1', '2026-12-21', '9'), { ad_id: '2' }, null]).ads).toEqual([])
  })
})

describe('some ads over some days', () => {
  const got = feed([
    insight('1', '2026-12-01', '30', { actions: [did(CHAT, '3')] }), insight('1', '2026-12-09', '10'), insight('2', '2026-12-02', '20', { actions: [did(CHAT, '4')] }),
    insight('3', '2026-12-02', '1', { actions: [did(CHAT, '1')] }), insight('4', '2026-12-02', '1', { campaign_name: 'Moonbeam PNG', actions: [did(CHAT, '9')] }),
  ])
  it('adds them up, and says what one inquiry cost', () => {
    const s = adSum(got, got.ads, { from: '2026-12-01', to: '2026-12-02' })
    expect([s.rm, s.got, s.shown, s.clicks, each(s)]).toEqual([52, 17, 4000, 80, 52 / 17])
    expect(each(adSum(got, got.ads, { from: '2026-12-09', to: '2026-12-09' }))).toBeNull()
  })
  it('ranks the cheapest of those that brought enough to say so, an excluded one never', () => {
    expect([fewIn({ from: '2026-12-01', to: '2026-12-25' }), fewIn({ from: '2026-12-19', to: '2026-12-25' }), fewIn({ from: '2026-12-25', to: '2026-12-25' })]).toEqual([20, 5, 2])
    expect(cheapest(got, got.ads, { from: '2026-12-01', to: '2026-12-02' }).map(r => r.ad.id)).toEqual(['2', '1'])
  })
  it('hands the Overview only what it shows', () => {
    const slim = slimFeed(got)
    expect(slim.ads.map(a => a.id)).toEqual(['1', '2', '3'])
    expect(slim.ads[0].days).toEqual([[0, 30, 3, 0, 0, 0], [8, 10, 0, 0, 0, 0]])
    expect([slim.sets, slim.camps]).toEqual([{}, {}])
  })
})

describe('names', () => {
  it('reads the sort an ad’s name begins with, in one spelling', () => {
    expect(adName('[产品USP]一张床，两种睡法')).toEqual({ sort: '产品 USP', says: '一张床，两种睡法' })
    expect(adName('CKJ-12@【介绍型短视频】 Sofa tour')).toEqual({ sort: '介绍型', says: 'Sofa tour' })
    expect(adName('Raya sofa [new]')).toEqual({ sort: '', says: 'Raya sofa [new]' })
    expect(adName('[Promotion]')).toEqual({ sort: '', says: '[Promotion]' })
  })
  it('says an outlet in a few letters', () => {
    expect([shortPlace(OUTLETS.kj), shortPlace({ name: 'Perai', brand: OUTLETS.kj.brand }), shortPlace({ name: 'Dreamcrafter', brand: { code: 'DC', name: 'Dreamcrafter' } }), shortPlace(undefined)]).toEqual(['KJ', 'Perai', 'DC', ''])
  })
})
