import { describe, expect, it } from 'vitest'
import { inquiryGaps, keepFor, brandingDays, combineSpend, daysFrom, daysOf, filledDay, leftOut, metaInquiries, shareOut, sheetInquiries, spendGaps, spendRanges, trackerBrand, type SheetBranding } from './spend-merge'
import { tabsIn } from './gsheet'

const mergeSpend = (db: { a: string; day: string; amt: number }[], reads: { a: string; since: string; until: string; rows: { a: string; day: string; amt: number }[] | null }[]) =>
  combineSpend(db, reads.map((r) => ({ ...r, rows: r.rows?.map((d) => ({ ...d, ba: 0 })) ?? null })), [], '2025-01-01')

describe('the report reads ad spend from Meta (2026-12-10: DC spend as the CRM reads it)', () => {
  it('asks the last three days (kept 10 min) and the days before them a calendar month a read (2026-12-11: "不要计算PNG")', () => {
    const r = spendRanges('2025-11-05', '2026-12-10')
    expect(r[0]).toEqual({ kind: 'old', since: '2025-11-01', until: '2025-11-30' })
    expect(r[1]).toEqual({ kind: 'old', since: '2025-12-01', until: '2025-12-31' })
    expect(r).toContainEqual({ kind: 'old', since: '2026-02-01', until: '2026-02-28' })
    expect(r.at(-2)).toEqual({ kind: 'old', since: '2026-12-01', until: '2026-12-07' })
    expect(r.at(-1)).toEqual({ kind: 'recent', since: '2026-12-08', until: '2026-12-10' })
    expect(r).toHaveLength(15)
    // every day once, none left out
    for (let i = 1; i < r.length; i++) expect(Date.parse(r[i].since) - Date.parse(r[i - 1].until)).toBe(86_400_000)
    expect(spendRanges('2026-12-01', '2026-12-03')).toEqual([{ kind: 'recent', since: '2026-12-01', until: '2026-12-03' }])
  })
  // 27 Dec 2026: the last answer of a month is kept by the month; one of half of it took the whole one's place (meta-kept.ts).
  it('asks a month from its first day and the last three days whole, whichever of their days are wanted', () => {
    expect(spendRanges('2026-11-30', '2026-12-04')).toEqual([{ kind: 'old', since: '2026-11-01', until: '2026-11-30' }, { kind: 'old', since: '2026-12-01', until: '2026-12-01' }, { kind: 'recent', since: '2026-12-02', until: '2026-12-04' }])
    expect(spendRanges('2026-12-09', '2026-12-10')).toEqual([{ kind: 'recent', since: '2026-12-08', until: '2026-12-10' }])
    expect(spendRanges('2027-01-01', '2027-01-01')).toEqual([{ kind: 'recent', since: '2026-12-30', until: '2027-01-01' }])
  })

  it('puts Meta’s days in place of the database’s for each stretch it answered, and keeps the rest', () => {
    const db = [
      { a: 'DC', day: '2026-12-09', amt: 107.02 },
      { a: 'DC', day: '2026-12-10', amt: 0.19 }, // Lead View's copy, read early this morning
      { a: 'DC', day: '2026-12-01', amt: 114.07 },
      { a: 'IR', day: '2026-12-10', amt: 5 },
    ]
    const out = mergeSpend(db, [
      { a: 'DC', since: '2026-12-08', until: '2026-12-10', rows: [{ a: 'DC', day: '2026-12-09', amt: 107.02 }, { a: 'DC', day: '2026-12-10', amt: 81.2 }] },
      { a: 'DC', since: '2025-11-05', until: '2026-12-07', rows: null }, // not back in time: the database's days stand
      { a: 'IR', since: '2026-12-08', until: '2026-12-10', rows: null }, // refused
    ])
    const sum = (a: string) => Math.round(out.filter((r) => r.a === a).reduce((s, r) => s + r.amt, 0) * 100) / 100
    expect(sum('DC')).toBe(302.29)
    expect(out).toContainEqual({ a: 'DC', day: '2026-12-10', amt: 81.2 })
    expect(out).not.toContainEqual({ a: 'DC', day: '2026-12-10', amt: 0.19 })
    expect(sum('IR')).toBe(5)
  })

  it('a day Meta has no spend for is gone, not left at the database’s old figure', () => {
    const out = mergeSpend([{ a: 'DC', day: '2026-12-10', amt: 9 }], [{ a: 'DC', since: '2026-12-08', until: '2026-12-10', rows: [] }])
    expect(out).toEqual([])
  })
})

describe('PNG campaigns are not counted (2026-12-10, the owner: "png 不算在内")', () => {
  it('leaves out a campaign named PNG, nothing else', () => {
    expect(leftOut('[CT] BA_Sofa (Broad) PNG CHI')).toBe(true)
    expect(leftOut('PNG - Video')).toBe(true)
    expect(leftOut('[BA] Traffic_IG Post')).toBe(false)
    expect(leftOut('[CT] EGM_Sofa - VID (Broad)')).toBe(false)
    expect(leftOut('Springboard')).toBe(false)
  })

  it('adds up the rest a day', () => {
    const rows = [
      { campaign_name: '[CT] EGM_Sofa (Broad)', spend: '100', date_start: '2026-12-01' },
      { campaign_name: '[BA] Traffic_IG Post', spend: '20.50', date_start: '2026-12-01' },
      { campaign_name: '[CT] BA_Sofa (Broad) PNG CHI', spend: '40', date_start: '2026-12-01' },
      { campaign_name: '[CT] BA_Sofa (Broad) PNG ENG', spend: '30', date_start: '2026-12-02' },
    ]
    expect(daysOf('A', rows)).toEqual([{ a: 'A', day: '2026-12-01', amt: 120.5, ba: 20.5, pm: 0 }])
  })
})

describe('a showroom’s branding comes from its own sheet (2026-12-10, the owner: "A，只读 Branding")', () => {
  const grid = [
    ['', 'Lead Tracker'],
    ['Date', 'Taxed Ad Spend', 'Lead Funnel\n Ad Spend', 'Branding\n Ad Spend', '8% SST'],
    ['01/12/2026', 'RM1,146.50', 'RM1,007.95', 'RM53.62', 'RM84.93'],
    ['02/12/2026', '', '', 'RM58.72', ''],
    ['03/12/2026', '', '', '', ''],
  ]

  it('reads the Branding Ad Spend column a day; a blank day is nothing', () => {
    expect(brandingDays(grid)).toEqual([{ day: '2026-12-01', amt: 53.62, funnel: 1007.95 }, { day: '2026-12-02', amt: 58.72, funnel: null }])
    expect(brandingDays([['Date', 'Name', 'Phone']])).toBeNull()
  })

  const reads = [{ a: 'A1', since: '2026-12-01', until: '2026-12-02', rows: [
    { a: 'A1', day: '2026-12-01', amt: 1061.57, ba: 53.62 },
    { a: 'A1', day: '2026-12-02', amt: 1000, ba: 58.72 },
  ] }]

  it('takes the sheet’s branding and leaves the [BA] campaigns out of Meta’s: nothing counted twice', () => {
    const out = combineSpend([], reads, [{ branch: 'PJ', accounts: ['A1'], days: [{ day: '2026-12-01', amt: 50 }, { day: '2026-12-02', amt: 60 }] }], '2026-12-01')
    expect(out).toEqual([
      { a: 'A1', day: '2026-12-01', amt: 1007.95 },
      { a: 'A1', day: '2026-12-02', amt: 941.28 },
      { a: 'sheet:PJ', day: '2026-12-01', amt: 50 },
      { a: 'sheet:PJ', day: '2026-12-02', amt: 60 },
    ])
  })

  it('a sheet not read keeps Meta’s [BA] campaigns', () => {
    const out = combineSpend([], reads, [{ branch: 'PJ', accounts: ['A1'], days: null }], '2026-12-01')
    expect(out.reduce((n, r) => n + r.amt, 0)).toBeCloseTo(2061.57)
  })

  it('on a day Meta was not read, the database’s figure stands and the sheet’s is not added on top', () => {
    const out = combineSpend([{ a: 'A1', day: '2026-12-03', amt: 900 }], reads,
      [{ branch: 'PJ', accounts: ['A1'], days: [{ day: '2026-12-03', amt: 70 }] }], '2026-12-01')
    expect(out.filter((r) => r.day === '2026-12-03')).toEqual([{ a: 'A1', day: '2026-12-03', amt: 900 }])
  })
})

describe('the sheet’s PM column', () => {
  it('reads PM a day beside branding; a day with PM and no branding still counts', () => {
    const grid = [['Date', 'Branding\n Ad Spend', 'PM'], ['01/12/2026', 'RM53.62', '25'], ['02/12/2026', '', '28'], ['03/12/2026', '', '']]
    expect(brandingDays(grid)).toEqual([{ day: '2026-12-01', amt: 53.62, pm: 25 }, { day: '2026-12-02', amt: 0, pm: 28 }])
    expect(sheetInquiries([{ branch: 'PJ', accounts: [], days: brandingDays(grid) }], '2026-12-02')).toEqual([{ b: 'PJ', day: '2026-12-02', n: 28 }])
  })
})

describe('inquiries read from Meta (2026-12-11, the owner: "两项都做")', () => {
  const act = (n: number) => [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: String(n) }, { action_type: 'link_click', value: '99' }]
  it('daysOf adds up the messages the ads started a day, PNG campaigns left out', () => {
    const d = daysOf('A', [
      { campaign_name: '[CT] Chat', spend: '100', date_start: '2026-12-09', actions: act(7) },
      { campaign_name: '[CT] Chat 2', spend: '0', date_start: '2026-12-09', actions: act(1) },
      { campaign_name: '[CT] Reach PNG', spend: '50', date_start: '2026-12-09', actions: act(3) },
    ])
    expect(d).toEqual([{ a: 'A', day: '2026-12-09', amt: 100, ba: 0, pm: 8 }])
  })
  it('a day every account was read is Meta’s sum; a day one was not falls back to the sheet’s PM', () => {
    const reads = [
      { a: 'A', since: '2026-12-08', until: '2026-12-10', rows: [{ a: 'A', day: '2026-12-09', amt: 1, ba: 0, pm: 5 }] },
      { a: 'B', since: '2026-12-08', until: '2026-12-10', rows: [{ a: 'B', day: '2026-12-09', amt: 1, ba: 0, pm: 2 }] },
      { a: 'A', since: '2026-12-01', until: '2026-12-07', rows: [{ a: 'A', day: '2026-12-05', amt: 1, ba: 0, pm: 9 }] },
      { a: 'B', since: '2026-12-01', until: '2026-12-07', rows: null },
    ]
    const sheets = [{ branch: 'CKJ', accounts: ['A', 'B'], days: [{ day: '2026-12-05', amt: 0, pm: 11 }, { day: '2026-12-09', amt: 0, pm: 99 }] }]
    expect(metaInquiries(reads, [{ id: 'CKJ', accounts: ['A', 'B'] }], sheets, '2026-12-01')).toEqual([
      { b: 'CKJ', day: '2026-12-09', n: 5, a: 'A' },
      { b: 'CKJ', day: '2026-12-09', n: 2, a: 'B' },
      { b: 'CKJ', day: '2026-12-05', n: 11, sh: true },
    ])
  })
})

describe('what Meta did not answer for (2026-12-27, Marketing › Performance)', () => {
  const B = [{ id: 'PJ', accounts: ['1', '2'] }, { id: 'CKJ', accounts: ['3'] }, { id: 'LV', accounts: [] }]
  const read = (a: string, since: string, until: string, rows: [] | null = []) => ({ a, since, until, rows })
  it('names the days one of a branch’s accounts was not read and its sheet does not say either', () => {
    const reads = [read('1', '2026-11-01', '2026-11-30'), read('2', '2026-11-01', '2026-11-30', null), read('1', '2026-12-01', '2026-12-03'), read('2', '2026-12-01', '2026-12-03'), read('3', '2026-11-01', '2026-11-30', null), read('3', '2026-12-01', '2026-12-03')]
    const sheets = [{ branch: 'PJ', accounts: ['1', '2'], days: [{ day: '2026-11-10', amt: 0, pm: 4 }, { day: '2026-11-11', amt: 0, pm: null }] }]
    expect(inquiryGaps(reads, B, sheets, '2026-11-01', '2026-12-03')).toEqual([
      { b: 'PJ', since: '2026-11-01', until: '2026-11-09' }, { b: 'PJ', since: '2026-11-11', until: '2026-11-30' }, { b: 'CKJ', since: '2026-11-01', until: '2026-11-30' },
    ])
    // One read from its sheet alone counts by that: a blank day there is 0.
    expect(inquiryGaps(reads, B, [{ branch: 'CKJ', accounts: ['3'], only: true, days: [] }], '2026-12-01', '2026-12-03')).toEqual([])
    // No token: nobody was asked at all.
    expect(inquiryGaps([], B, [], '2026-12-01', '2026-12-03').map((g) => g.b)).toEqual(['PJ', 'CKJ'])
  })
  it('makes a stretch of the last answers there are, each day by the newest that has it', () => {
    const last = (since: string, until: string, at: number) => ({ since, until, at, rows: [since, until].map((day) => ({ day, at })) })
    expect(daysFrom({ since: '2026-12-01', until: '2026-12-25' }, [last('2026-12-01', '2026-12-23', 1), last('2026-12-22', '2026-12-24', 2)])).toEqual([
      { since: '2026-12-01', until: '2026-12-21', at: 1, late: true, rows: [{ day: '2026-12-01', at: 1 }] },
      { since: '2026-12-22', until: '2026-12-24', at: 2, late: true, rows: [{ day: '2026-12-22', at: 2 }, { day: '2026-12-24', at: 2 }] },
      { since: '2026-12-25', until: '2026-12-25', at: null, late: false, rows: null },
    ])
    expect(daysFrom({ since: '2026-12-01', until: '2026-12-02' }, [])).toEqual([{ since: '2026-12-01', until: '2026-12-02', at: null, late: false, rows: null }])
  })
  it('names the days a branch’s ad spend is not known of, and from when its last days are', () => {
    const day = (a: string, since: string, until: string, over: object = {}) => ({ a, since, until, rows: [], at: 9_000, late: false, ...over })
    const gone = { rows: null, at: null }
    const reads = [day('1', '2026-12-01', '2026-12-27'), day('2', '2026-12-01', '2026-12-24'), day('2', '2026-12-25', '2026-12-26', { at: 5_000, late: true }), day('2', '2026-12-27', '2026-12-27', gone), day('3', '2026-12-01', '2026-12-27', gone)]
    const of = (db: { a: string; day: string; amt: number; at?: number }[], sheets: SheetBranding[] = []) => spendGaps(reads, B, sheets, db, '2026-12-01', '2026-12-27', '2026-12-25')
    // Lead View's copy has one account's morning, a day of nothing: known, and from when.
    expect(of([{ a: '2', day: '2026-12-27', amt: 0, at: 4 }])).toEqual({ gaps: [{ b: 'CKJ', since: '2026-12-01', until: '2026-12-27' }], late: [{ b: 'PJ', at: 4_000 }] })
    expect(of([]).gaps[0]).toEqual({ b: 'PJ', since: '2026-12-27', until: '2026-12-27' })
    // A showroom whose sheet is filled in needs neither.
    const filled = [{ branch: 'PJ', accounts: ['1', '2'], days: ['2026-12-25', '2026-12-26', '2026-12-27'].map((d) => ({ day: d, amt: 0, funnel: 5, pm: 1 })) }, { branch: 'CKJ', accounts: ['3'], only: true, days: [] }]
    expect(of([], filled)).toEqual({ gaps: [], late: [] })
  })
  it('keeps an answer the longer, the longer its days are over', () => {
    expect(['2026-12-27', '2026-12-25', '2026-12-24', '2026-12-19', '2026-11-30', '2026-10-31'].map((d) => keepFor(d, '2026-12-27'))).toEqual([600, 600, 3600, 86400, 86400, 604800])
  })
})

describe('a day the sheet is filled in is the sheet’s (2026-12-14, the owner: "上方lead 和广告费，你就抓google sheet 的")', () => {
  const reads = [
    { a: 'A', since: '2026-12-01', until: '2026-12-03', rows: [{ a: 'A', day: '2026-12-01', amt: 300, ba: 50, pm: 20 }, { a: 'A', day: '2026-12-02', amt: 90, ba: 10, pm: 4 }] },
    { a: 'B', since: '2026-12-01', until: '2026-12-03', rows: [{ a: 'B', day: '2026-12-01', amt: 100, ba: 0, pm: 10 }] },
  ]
  const day1 = { day: '2026-12-01', amt: 55, funnel: 400, pm: 25 }
  // 2 Dec: typed as zeros; 3 Dec: blank.
  const sheets = [{ branch: 'PJ', accounts: ['A', 'B'], days: [day1, { day: '2026-12-02', amt: 0, funnel: 0, pm: 0 }, { day: '2026-12-03', amt: 0, funnel: null, pm: null }] }]

  it('spend: the sheet’s funnel and branding, split over the accounts as Meta does; a day of zeros keeps all of Meta’s', () => {
    const out = combineSpend([], reads, sheets, '2026-12-01')
    const sum = (day: string) => out.filter((r) => r.day === day).reduce((t, r) => t + r.amt, 0)
    expect(sum('2026-12-01')).toBeCloseTo(455)
    expect(sum('2026-12-02')).toBe(90)
    expect(out.filter((r) => r.day === '2026-12-01').every((r) => r.sh)).toBe(true)
    expect(out.find((r) => r.a === 'sheet:PJ')).toEqual({ a: 'sheet:PJ', day: '2026-12-01', amt: 55, sh: true })
  })
  it('spend: the database’s copy is replaced too, and a day Meta has nothing for is kept whole', () => {
    const out = combineSpend([{ a: 'A', day: '2026-12-01', amt: 999 }], [], sheets, '2026-12-01')
    expect(out).toEqual([{ a: 'A', day: '2026-12-01', amt: 400, sh: true }, { a: 'sheet:PJ', day: '2026-12-01', amt: 55, sh: true }])
    expect(combineSpend([], [], sheets, '2026-12-01')[0]).toEqual({ a: 'sheet-ads:PJ', day: '2026-12-01', amt: 400, sh: true })
  })
  it('inquiries: the sheet’s PM, Meta’s only on a day it is not filled in', () => {
    const out = metaInquiries(reads, [{ id: 'PJ', accounts: ['A', 'B'] }], sheets, '2026-12-01')
    expect(out.filter((r) => r.sh).map((r) => [r.a, r.n])).toEqual([['A', 17], ['B', 8]])
    expect(out.filter((r) => !r.sh)).toEqual([{ b: 'PJ', day: '2026-12-02', n: 4, a: 'A' }])
    expect(filledDay({ day: 'x', amt: 0, pm: 9 })).toBe(false) // no funnel column: the sheet cannot be the whole
  })
  it('shareOut adds up to the total exactly', () => {
    expect(shareOut(10, [1, 1, 1], 1)).toEqual([4, 3, 3])
    expect(shareOut(100, [1, 1, 1], 0.01).reduce((a, b) => a + b, 0)).toBeCloseTo(100)
    expect(shareOut(5, [0, 0], 1)).toEqual([0, 0])
  })
})

describe('a showroom read from its sheet alone (CKJ, 2026-12-15)', () => {
  const sheet = { branch: 'CKJ', accounts: ['1', '2'], only: true, days: [
    { day: '2026-12-01', amt: 30, funnel: 100, pm: 12 },
    { day: '2026-12-02', amt: 0, funnel: 0, pm: 0 },
  ] }
  const reads = [{ a: '1', since: '2026-12-01', until: '2026-12-03', rows: [
    { a: '1', day: '2026-12-01', amt: 80, ba: 0, pm: 9 }, { a: '1', day: '2026-12-02', amt: 70, ba: 0, pm: 5 }, { a: '1', day: '2026-12-03', amt: 60, ba: 0, pm: 4 },
  ] }]
  it('takes every day\'s spend from the sheet, a blank or zero day as 0, never Meta\'s', () => {
    const rows = combineSpend([{ a: '2', day: '2026-12-03', amt: 5 }], reads, [sheet], '2026-12-01')
    expect(rows.sort((x, y) => x.a.localeCompare(y.a))).toEqual([
      { a: 'sheet-ads:CKJ', day: '2026-12-01', amt: 100, sh: true },
      { a: 'sheet:CKJ', day: '2026-12-01', amt: 30, sh: true },
    ])
  })
  it('counts inquiries from the sheet\'s PM alone', () => {
    expect(metaInquiries(reads, [{ id: 'CKJ', accounts: ['1', '2'] }], [sheet], '2026-12-01')).toEqual([{ b: 'CKJ', day: '2026-12-01', n: 12, sh: true }])
  })
  it('keeps Meta\'s figures while the sheet could not be read', () => {
    expect(combineSpend([], reads, [{ ...sheet, days: null }], '2026-12-01').map((r) => r.amt)).toEqual([80, 70, 60])
  })
})

describe('a tracker tab a brand', () => {
  it('names the brand of a Performance Tracker@ tab, never a Filter copy', () => {
    expect(["Performance Tracker@2990's Mini", ' Performance Tracker @ The Couch Factory ', 'Performance Tracker Filter@Carress', 'Dashboard'].map(trackerBrand))
      .toEqual(["2990's Mini", 'The Couch Factory', null, null])
  })
  it('reads the tabs by name from the sheet page', () => {
    expect(tabsIn('items.push({name: "Performance Tracker@2990\\x27s Mini", pageUrl: "https:\\/\\/x\\/sheet?headers\\x3dtrue&gid=12", gid: "12"});')).toEqual([{ gid: '12', name: "Performance Tracker@2990's Mini" }])
  })
  it('adds the brands up, each day keeping its brand', () => {
    const s = { branch: 'CKJ', accounts: [], only: true, days: [
      { day: '2026-12-01', amt: 0, funnel: 100, pm: 10, brand: 'Carress' }, { day: '2026-12-01', amt: 0, funnel: 40, pm: 4, brand: 'The Couch Factory' }] }
    expect(combineSpend([], [], [s], '2026-12-01').map((r) => [r.brand, r.amt])).toEqual([['Carress', 100], ['The Couch Factory', 40]])
    expect(metaInquiries([], [{ id: 'CKJ', accounts: [] }], [s], '2026-12-01').map((r) => [r.brand, r.n])).toEqual([['Carress', 10], ['The Couch Factory', 4]])
  })
})
