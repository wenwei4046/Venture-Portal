import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adIdsOf, forgetAdMisses, metaAdName, nameAdsFromMeta, refreshAdStatuses, listMetaAds, crmAdNumbers, crmPages, metaAdInsights, metaAdDaily, metaAdThumbs, metaAdBudget, metaAdPermalink } from './crm-ad-names-meta'

// An ad's name from Ads Manager (2026-10-19, mig 20261019100000): a webhook delivery with an ad nobody named asks
// Graph for it and keeps it as source 'meta'; a named ad is never asked; an ad the token cannot see is not asked
// again for six hours.
const graph = (names: Record<string, string>) => vi.fn(async (url: string | URL | Request) => {
  const id = String(url).match(/\/(\d+)\?fields=name/)?.[1] ?? ''
  return names[id]
    ? new Response(JSON.stringify({ name: names[id], id }), { status: 200 })
    : new Response(JSON.stringify({ error: { code: 100, error_subcode: 33 } }), { status: 400 })
}) as unknown as typeof fetch

function db(named: string[] = []) {
  const kept: Array<{ p_ad: string; p_name: string }> = []
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    if (fn === 'crm_ads_unnamed') return { data: (args.p_ids as string[]).filter(i => !named.includes(i)), error: null }
    if (fn === 'crm_meta_name_ad') { kept.push(args as { p_ad: string; p_name: string }); return { data: true, error: null } }
    return { data: null, error: { message: 'unknown' } }
  })
  return { client: { rpc } as unknown as SupabaseClient, rpc, kept }
}

beforeEach(() => forgetAdMisses())

describe('ad names from Ads Manager', () => {
  it('takes each well-formed ad id once', () => {
    expect(adIdsOf([
      { ad: { sourceId: '120254841448710368' } }, { ad: { sourceId: '120254841448710368' } },
      { ad: { sourceId: 'abc' } }, { ad: null }, {},
    ])).toEqual(['120254841448710368'])
  })

  it('asks Graph with the token in the header, never the address', async () => {
    const f = graph({ '120254841448710368': '[痛点型] - 乱报价的危险 (WA)' })
    expect(await metaAdName('120254841448710368', 'TOKEN', f)).toBe('[痛点型] - 乱报价的危险 (WA)')
    const [url, init] = (f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(String(url)).not.toContain('TOKEN')
    expect((init as RequestInit).headers).toEqual({ Authorization: 'Bearer TOKEN' })
  })

  it('keeps the name of an ad nobody named, and leaves a named one alone', async () => {
    const d = db(['111111'])
    const n = await nameAdsFromMeta(d.client, ['111111', '222222'], 'T', graph({ '111111': 'Old', '222222': 'Video Ads-15/10' }))
    expect(n).toBe(1)
    expect(d.kept).toEqual([{ p_ad: '222222', p_name: 'Video Ads-15/10' }])
  })

  it('an ad the token cannot see keeps its headline and is not asked again soon', async () => {
    const d = db(), f = graph({})
    expect(await nameAdsFromMeta(d.client, ['333333'], 'T', f, 0)).toBe(0)
    expect(await nameAdsFromMeta(d.client, ['333333'], 'T', f, 60_000)).toBe(0)
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1)
    await nameAdsFromMeta(d.client, ['333333'], 'T', f, 7 * 60 * 60_000)
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(2)
  })

  it('no token, no ads, or a failing database: nothing asked, nothing thrown', async () => {
    const d = db(), f = graph({ '444444': 'X' })
    expect(await nameAdsFromMeta(d.client, ['444444'], undefined, f)).toBe(0)
    expect(await nameAdsFromMeta(d.client, [], 'T', f)).toBe(0)
    const broken = { rpc: vi.fn(async () => { throw new Error('down') }) } as unknown as SupabaseClient
    expect(await nameAdsFromMeta(broken, ['444444'], 'T', f)).toBe(0)
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0)
  })
})

// Whether each ad is still running (2026-10-22, mig 20261022120000): the hourly sweep asks Graph ad by ad and keeps
// each status; an ad the token cannot see is skipped.
describe('ad statuses from Ads Manager', () => {
  function statusDb(ids: string[]) {
    const kept: Array<{ p_ad: string; p_status: string }> = []
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'crm_ads_to_check') return { data: ids, error: null }
      if (fn === 'crm_meta_ad_status') { kept.push(args as { p_ad: string; p_status: string }); return { data: true, error: null } }
      if (fn === 'crm_meta_ad_run') { runs.push(args); return missingRun ? { data: null, error: { message: 'function does not exist' } } : { data: true, error: null } }
      return { data: null, error: { message: 'unknown' } }
    })
    return { client: { rpc } as unknown as SupabaseClient, kept, runs }
  }
  const runs: Record<string, unknown>[] = []
  let missingRun = false
  beforeEach(() => { runs.length = 0; missingRun = false })

  // 2026-11-11: Reports › Overview's Start date / End date — the ad set's run kept with the status, for every ad.
  it("keeps the ad set's start and end with the status; an ad with no start keeps none", async () => {
    const d = statusDb(['111111', '222222'])
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      expect(u).toContain('fields=name,effective_status,adset{start_time,end_time}')
      if (u.includes('/111111?')) return new Response(JSON.stringify({ name: 'A', effective_status: 'ACTIVE', adset: { start_time: '2026-10-20T09:00:00+0800', end_time: '2026-11-30T23:59:00+0800' } }), { status: 200 })
      return new Response(JSON.stringify({ name: 'B', effective_status: 'PAUSED', adset: {} }), { status: 200 })
    }) as unknown as typeof fetch
    expect(await refreshAdStatuses(d.client, 'T', f)).toBe(2)
    expect(runs).toEqual([{ p_ad: '111111', p_start: '2026-10-20T09:00:00+0800', p_end: '2026-11-30T23:59:00+0800' }])
  })

  it('a database without crm_meta_ad_run yet still keeps every status', async () => {
    missingRun = true
    const d = statusDb(['111111'])
    const f = vi.fn(async () => new Response(JSON.stringify({ name: 'A', effective_status: 'ACTIVE', adset: { start_time: '2026-10-20T09:00:00+0800' } }), { status: 200 })) as unknown as typeof fetch
    expect(await refreshAdStatuses(d.client, 'T', f)).toBe(1)
    expect(runs).toEqual([{ p_ad: '111111', p_start: '2026-10-20T09:00:00+0800', p_end: null }])
  })

  it('asks each ad and keeps its status, skipping the ad Graph cannot see', async () => {
    const d = statusDb(['111111', '222222', '333333'])
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('/111111?fields=name,effective_status')) return new Response(JSON.stringify({ name: 'A', effective_status: 'ACTIVE' }), { status: 200 })
      if (u.includes('/222222?')) return new Response(JSON.stringify({ name: 'B', effective_status: 'campaign_paused' }), { status: 200 })
      return new Response('{}', { status: 400 })
    }) as unknown as typeof fetch
    expect(await refreshAdStatuses(d.client, 'T', f)).toBe(2)
    expect(d.kept).toEqual([{ p_ad: '111111', p_name: 'A', p_status: 'ACTIVE' }, { p_ad: '222222', p_name: 'B', p_status: 'CAMPAIGN_PAUSED' }])
  })

  it('does nothing without a token', async () => {
    expect(await refreshAdStatuses(statusDb(['111111']).client, undefined)).toBe(0)
  })

  // 2 January 2027: it answered 0 whatever had gone wrong.
  it('tells whoever asks what the database refused, and when Meta knew not one of them', async () => {
    const heard = async (client: SupabaseClient, known: (url: string) => boolean) => {
      const wrong: unknown[] = []
      await refreshAdStatuses(client, 'T', (async (url: string) => (known(url) ? Response.json({ name: 'A', effective_status: 'ACTIVE' }) : new Response('{}', { status: 400 }))) as unknown as typeof fetch, undefined, e => wrong.push(e))
      return wrong
    }
    const keyless = vi.fn()
    await refreshAdStatuses(statusDb(['111111']).client, undefined, undefined, undefined, keyless)
    expect(keyless).toHaveBeenCalledWith('not-set')
    const no = { code: '42883' }
    const two = () => statusDb(['111111', '222222']).client
    expect(await heard(two(), url => url.includes('/111111?'))).toEqual([])
    expect(await heard(two(), () => false)).toEqual(['no-answer'])
    expect(await heard(statusDb([]).client, () => false)).toEqual([])
    expect(await heard({ rpc: async () => ({ data: null, error: no }) } as unknown as SupabaseClient, () => true)).toEqual([no])
    expect(await heard({ rpc: async (fn: string) => (fn === 'crm_ads_to_check' ? { data: ['111111'], error: null } : { data: null, error: no }) } as unknown as SupabaseClient, () => true)).toEqual([no])
  })
})

describe('the ads Meta lists for "+"', () => {
  it('reads every account, leaves deleted ones to Meta’s filter, running first then newest', async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('me/adaccounts')) return new Response(JSON.stringify({ data: [{ id: 'act_1', name: 'IR@The Conts' }, { id: 'bad' }] }), { status: 200 })
      if (u.includes('act_1/ads')) return new Response(JSON.stringify({ data: [
        { id: '111111', name: 'Old paused', effective_status: 'PAUSED', created_time: '2026-10-01T00:00:00+0800' },
        { id: '222222', name: 'New running', effective_status: 'ACTIVE', created_time: '2026-10-19T00:00:00+0800' },
        { id: 'x', name: 'bad id' },
      ] }), { status: 200 })
      return new Response('{}', { status: 400 })
    }) as unknown as typeof fetch
    const rows = await listMetaAds('T', f)
    expect(rows.map(r => [r.id, r.status, r.account])).toEqual([['222222', 'ACTIVE', 'IR@The Conts'], ['111111', 'PAUSED', 'IR@The Conts']])
    expect(String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[1][0])).toContain('filtering=')
  })
  it('throws when Meta refuses the accounts', async () => {
    await expect(listMetaAds('T', vi.fn(async () => new Response('{}', { status: 400 })) as unknown as typeof fetch)).rejects.toThrow()
  })
})

describe("only the ads sent to the CRM's ad number", () => {
  it('keeps an ad whose ad set sends people to 018-358 0219, drops the rest', async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('me/adaccounts')) return new Response(JSON.stringify({ data: [{ id: 'act_1', name: 'IR@The Conts' }] }), { status: 200 })
      if (u.includes('act_1/ads')) return new Response(JSON.stringify({ data: [
        { id: '111111', name: 'Ours', effective_status: 'ACTIVE', adset: { promoted_object: { page_id: '102351059576534', whatsapp_phone_number: '60183580219' } } },
        { id: '222222', name: 'Other number', effective_status: 'ACTIVE', adset: { promoted_object: { page_id: '478652958664343', whatsapp_phone_number: '601160716133' } } },
        { id: '333333', name: 'Messenger', effective_status: 'ACTIVE', adset: { promoted_object: { page_id: '478652958664343' } } },
      ] }), { status: 200 })
      if (u.includes('fields=name')) return new Response(JSON.stringify({ name: 'The Conts' }), { status: 200 })
      return new Response('{}', { status: 400 })
    }) as unknown as typeof fetch
    const rows = await listMetaAds('T', f, { numbers: crmAdNumbers(undefined) })
    expect(rows.map(r => r.id)).toEqual(['111111'])
    expect(rows[0].pageName).toBe('The Conts')
    expect((await listMetaAds('T', f)).length).toBe(3)
  })
  it("keeps a Click-to-Messenger ad on one of the CRM's Pages, not another Page's", async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url)
      if (u.includes('me/adaccounts')) return new Response(JSON.stringify({ data: [{ id: 'act_1', name: 'IR@The Conts' }] }), { status: 200 })
      if (u.includes('act_1/ads')) return new Response(JSON.stringify({ data: [
        { id: '444444', name: 'Conts Messenger', effective_status: 'ACTIVE', adset: { destination_type: 'MESSENGER', promoted_object: { page_id: '102351059576534' } } },
        { id: '555555', name: '2990 Messenger', effective_status: 'ACTIVE', adset: { destination_type: 'MESSENGER', promoted_object: { page_id: '946946021838962' } } },
        { id: '666666', name: 'Conts website', effective_status: 'ACTIVE', adset: { destination_type: 'WEBSITE', promoted_object: { page_id: '102351059576534' } } },
      ] }), { status: 200 })
      if (u.includes('fields=name')) return new Response(JSON.stringify({ name: 'The Conts' }), { status: 200 })
      return new Response('{}', { status: 400 })
    }) as unknown as typeof fetch
    const rows = await listMetaAds('T', f, { numbers: crmAdNumbers(undefined), pages: crmPages('102351059576534, x') })
    expect(rows.map(r => r.id)).toEqual(['444444'])
  })
  it('reads other numbers from the server when named', () => {
    expect(crmAdNumbers(undefined)).toEqual(['60183580219'])
    expect(crmAdNumbers('+60 18-358 0219, 60189079042')).toEqual(['60183580219', '60189079042'])
  })
})

describe("an ad's figures from Ads Manager", () => {
  it('reads spend, delivery and messaging conversations for the range', async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      expect(decodeURIComponent(String(url))).toContain('"since":"2026-10-01","until":"2026-10-22"')
      return new Response(JSON.stringify({ data: [{ spend: '123.45', impressions: '9000', reach: '4000', inline_link_clicks: '80', clicks: '120', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '15' }] }] }), { status: 200 })
    }) as unknown as typeof fetch
    expect(await metaAdInsights('111111', 'T', '2026-10-01', '2026-10-22', f)).toEqual({ spend: 123.45, impr: 9000, reach: 4000, clicks: 80, allClicks: 120, msgconv: 15 })
  })
  it('answers zeros with no delivery, null for an ad the token cannot see', async () => {
    expect(await metaAdInsights('111111', 'T', '2026-10-01', '2026-10-22', vi.fn(async () => new Response('{"data":[]}', { status: 200 })) as unknown as typeof fetch)).toEqual({ spend: 0, impr: 0, reach: 0, clicks: 0, allClicks: 0, msgconv: 0 })
    expect(await metaAdInsights('111111', 'T', '2026-10-01', '2026-10-22', vi.fn(async () => new Response('{}', { status: 400 })) as unknown as typeof fetch)).toBeNull()
  })
})

describe("an ad's figures day by day (Ads Performance's chart, 2026-10-23)", () => {
  it('keys each day by its date and asks Graph for time_increment=1', async () => {
    const f = vi.fn(async (_url: string | URL | Request) => new Response(JSON.stringify({ data: [
      { date_start: '2026-10-20', spend: '10.5', impressions: '300', reach: '200', inline_link_clicks: '4', clicks: '9', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '2' }] },
      { date_start: '2026-10-21', spend: '7', impressions: '100', reach: '90', inline_link_clicks: '1', clicks: '2' },
    ] }), { status: 200 })) as unknown as typeof fetch
    const days = await metaAdDaily('111111', 'T', '2026-10-20', '2026-10-21', f)
    expect(days).toEqual({ '2026-10-20': { spend: 10.5, impr: 300, reach: 200, clicks: 4, allClicks: 9, msgconv: 2 }, '2026-10-21': { spend: 7, impr: 100, reach: 90, clicks: 1, allClicks: 2, msgconv: 0 } })
    expect(String((f as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0])).toContain('time_increment=1')
  })
  it('answers null for an ad the token cannot see, or a bad id', async () => {
    expect(await metaAdDaily('111111', 'T', '2026-10-20', '2026-10-21', vi.fn(async () => new Response('{}', { status: 400 })) as unknown as typeof fetch)).toBeNull()
    expect(await metaAdDaily('abc', 'T', '2026-10-20', '2026-10-21')).toBeNull()
  })
})

describe("each ad's picture, full size (2026-10-27: \"截图改成大图\")", () => {
  const answer = (creative: unknown) => vi.fn(async () => new Response(JSON.stringify({ creative }), { status: 200 })) as unknown as typeof fetch
  it('asks Meta for an 800 px thumbnail, never its 64 px default', async () => {
    const f = answer({ thumbnail_url: 'https://scontent.xx.fbcdn.net/t.jpg' })
    await metaAdThumbs(['120251332896640103'], 'tok', f)
    const url = decodeURIComponent(String((f as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0]))
    expect(url).toContain('creative.thumbnail_width(800).thumbnail_height(800)')
  })
  it("takes the creative's image, else a video's cover, else a link ad's picture, else the thumbnail", async () => {
    const id = '120251332896640103', fb = (n: string) => `https://scontent.xx.fbcdn.net/${n}.jpg`
    expect(await metaAdThumbs([id], 't', answer({ image_url: fb('img'), thumbnail_url: fb('th') }))).toEqual({ [id]: fb('img') })
    expect(await metaAdThumbs([id], 't', answer({ thumbnail_url: fb('th'), object_story_spec: { video_data: { image_url: fb('cover') } } }))).toEqual({ [id]: fb('cover') })
    expect(await metaAdThumbs([id], 't', answer({ thumbnail_url: fb('th'), object_story_spec: { link_data: { picture: fb('pic') } } }))).toEqual({ [id]: fb('pic') })
    expect(await metaAdThumbs([id], 't', answer({ thumbnail_url: fb('th') }))).toEqual({ [id]: fb('th') })
    expect(await metaAdThumbs([id], 't', answer({ image_url: 'https://evil.example.com/x.jpg' }))).toEqual({})
  })
})

describe("an ad's daily budget (2026-10-27: \"让系统读取每支广告的日预算\")", () => {
  const answer = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch
  const id = '120251332896640103'
  it("reads the ad set's budget, in ringgit", async () => {
    expect(await metaAdBudget(id, 't', answer({ adset: { id: '9', daily_budget: '7000' }, campaign: { id: '5' } }))).toEqual({ daily: 70, lifetime: null, key: 'adset:9', level: 'adset' })
  })
  it("falls back to the campaign's when the campaign holds it", async () => {
    expect(await metaAdBudget(id, 't', answer({ adset: { id: '9' }, campaign: { id: '5', daily_budget: '40000' } }))).toEqual({ daily: 400, lifetime: null, key: 'campaign:5', level: 'campaign' })
  })
  it('keeps a lifetime budget, and gives nothing for an ad it cannot read', async () => {
    expect(await metaAdBudget(id, 't', answer({ adset: { id: '9', lifetime_budget: '150000' } }))).toEqual({ daily: null, lifetime: 1500, key: 'adset:9', level: 'adset' })
    expect(await metaAdBudget(id, 't', vi.fn(async () => new Response('{}', { status: 400 })) as unknown as typeof fetch)).toBeNull()
  })
})

// Insight / Ads Performance's ↗ (2026-11-14 — the owner: "所有广告点进去的链接是看不到的"): an ad's post is unpublished, so
// Facebook opens it at /<page>/posts/<post> and answers "This isn't available" at /<page>_<post>.
describe('where an ad can be seen', () => {
  const answer = (creative: object) => vi.fn(async () => new Response(JSON.stringify({ creative }), { status: 200 })) as unknown as typeof fetch
  it('opens the post at /<page>/posts/<post>, never /<page>_<post>', async () => {
    const url = await metaAdPermalink('52625304217664', 't', answer({ effective_object_story_id: '102351059576534_1022808454194916' }))
    expect(url).toBe('https://www.facebook.com/102351059576534/posts/1022808454194916')
  })
  it('an Instagram post as Meta gives it; nothing it cannot read', async () => {
    expect(await metaAdPermalink('52625304217664', 't', answer({ instagram_permalink_url: 'https://www.instagram.com/p/abc/' }))).toBe('https://www.instagram.com/p/abc/')
    expect(await metaAdPermalink('52625304217664', 't', answer({ effective_object_story_id: 'nope' }))).toBeNull()
    expect(await metaAdPermalink('x', 't', answer({}))).toBeNull()
  })
})
