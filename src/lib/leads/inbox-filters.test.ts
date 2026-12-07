import { describe, expect, it } from 'vitest'
import { adGroupMenu, adGroupOf, replierOf } from './inbox-filters'

describe('adGroupOf', () => {
  it('campaign first, else the ad, else Organic', () => {
    expect(adGroupOf({ adId: '1', adCampaign: 'Raya Sale', adName: 'A', sourceAd: 'Chat' })).toEqual({ key: 'c:Raya Sale', label: 'Raya Sale' })
    expect(adGroupOf({ adId: '1', adCampaign: '', adName: '', sourceAd: 'Chat with us' })).toEqual({ key: 'a:1', label: 'Chat with us' })
    expect(adGroupOf({ adId: '9', sourceAd: '' })).toEqual({ key: 'a:9', label: 'Ad 9' })
    expect(adGroupOf({ adId: null, sourceAd: '' })).toEqual({ key: 'organic', label: 'Organic' })
  })
})

describe('replierOf', () => {
  it('AI over a template over CS', () => {
    expect(replierOf({ aiOn: true, flowState: 'running' })).toBe('ai')
    expect(replierOf({ aiOn: false, flowState: 'running' })).toBe('template')
    expect(replierOf({ flowState: 'done' })).toBe('cs')
  })
})

describe('adGroupMenu', () => {
  it('counts each group, most first, Organic last', () => {
    const rows = [
      { adId: null, sourceAd: '' }, { adId: null, sourceAd: '' }, { adId: null, sourceAd: '' },
      { adId: '1', sourceAd: 'A' }, { adId: '2', sourceAd: 'B' }, { adId: '2', sourceAd: 'B' },
    ]
    expect(adGroupMenu(rows).map(g => [g.label, g.n])).toEqual([['B', 2], ['A', 1], ['Organic', 3]])
  })
})
