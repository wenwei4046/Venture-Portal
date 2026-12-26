// Local PostgreSQL check of 20261227055000 (2026-12-27 — Marketing View v2, the Calendar): what falls on a day beside the
// tasks and the campaigns — the dates the minutes set and whose they are, the companies' key dates, HR's holidays —, who may
// read it and how far at once. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice.
// No live I/O.
import { id, marketingDb, S, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261227050000' })
const { q, peek1, as, asSystem, check, refuses, one } = m
const MIG = '20261227055000_marketing_calendar_v2.sql'
await asSystem()
await q(`INSERT INTO public.mkt_subsidiaries (code, name, dot) VALUES ('2990', '2990 Home', 'oklch(0.64 0.15 295)'), ('HK', 'Hookka', 'oklch(0.5 0.1 10)')`)
await m.run(MIG)
await m.run(MIG)
check((await q(`SELECT code, dot FROM public.mkt_subsidiaries ORDER BY code`)).map(r => [r.code, r.dot]), [['2990', 'rgb(238 108 53)'], ['CAR', 'rgb(206 38 84)'], ['HK', 'oklch(0.5 0.1 10)']],
  'a company in the design’s colour, where it wore the one it was seeded with')

const read = (from = '2026-12-01', to = '2027-01-31', user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_calendar($1::date, $2::date)`, [from, to]))
const no = async (user, actions, params, pattern, what, role = 'authenticated') => { await as(user, actions, role); await refuses(`SELECT public.mkt_calendar($1::date, $2::date)`, params, pattern, what) }

// ── Who, and how far ────────────────────────────────────────────────────────────────────────────────────────────────
await no(U.lee, [], ['2026-12-01', '2026-12-31'], /not open to your account/, 'Marketing · View reads it')
await no(null, [], ['2026-12-01', '2026-12-31'], /permission denied/, 'the publishable key does not', 'anon')
await no(U.siti, VIEW, ['2026-12-01', '2028-01-31'], /at most 400 days/, 'a year and a bit at once')
await no(U.siti, VIEW, ['2026-12-31', '2026-12-01'], /at most 400 days/, 'its end after its start')
await no(U.siti, VIEW, [null, '2026-12-01'], /at most 400 days/, 'both ends')
check(await read(), { minutes: [], keyDates: [], holidays: [] }, 'nothing written')

// ── The dates the minutes set ───────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const FIELDS = [{ id: 'a', name: 'Attendees', type: 'People', lock: true }, { id: 'c', name: 'Crew', type: 'People' }, { id: 's', name: 'Shoot date', type: 'Date' }, { id: 'n', name: 'Next meeting', type: 'Date' },
  { id: 'x', name: 'Place', type: 'Short text' }]
await q(`INSERT INTO public.mkt_minutes_templates (id, name, fields, rules) VALUES ($1, 'Shoot', $2::jsonb, '{}')`, [id(500), JSON.stringify(FIELDS)])
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, fields, rules) VALUES ($1, 1, $2::jsonb, '{}')`, [id(500), JSON.stringify(FIELDS)])
const made = async (n, vals, by = null) => {
  await q(`INSERT INTO public.mkt_projects (id, track_id, kind, subsidiary_id, title) VALUES ($1, $2, 'quick', $3, $4)`, [id(600 + n), `TSK-CAR-2612-00${n}`, CAR, `Task ${n}`])
  await q(`INSERT INTO public.mkt_minutes (id, project_id, template_id, template_version, intake, title, vals, created_by, created_at) VALUES ($1, $2, $3, 1, true, $4, $5::jsonb, $6, $7)`,
    [id(700 + n), id(600 + n), id(500), `Shoot ${n}`, JSON.stringify(vals), by, `2026-12-0${n}T17:00:00Z`])
}
await made(1, { Attendees: [S.mei, S.ali], Crew: [S.ali, S.kai], 'Shoot date': '2026-12-29', 'Next meeting': '2027-03-01', Place: 'Studio 2' }, U.siti)
await made(2, { Attendees: [S.mei], 'Shoot date': '2026-11-30' })
await made(3, { Attendees: [S.josiah], 'Next meeting': '2027-01-06', 'Shoot date': 'next week' })
await made(4, {})
const got = (await read()).minutes
check(got.map(x => [x.id, x.dates]), [[id(701), [{ name: 'Shoot date', day: '2026-12-29' }]], [id(703), [{ name: 'Next meeting', day: '2027-01-06' }]]],
  'only the dates that fall in it, each by its field; none in it, and the minutes are not there; a day typed as words is no day')
check([got[0].people, got[1].people], [[S.mei, S.ali, S.kai, S.siti].sort(), [S.josiah]], 'whose they are: everybody named on them, once, and whoever wrote them')
check([Object.keys(got[0]).sort(), JSON.stringify(got).includes('Studio 2')], [['dates', 'id', 'people'], false], 'nothing else of them: their name, their page and their words are the list’s')
check((await as(U.siti, VIEW).then(() => one(`SELECT public.mkt_minutes_list()`))).rows.map(r => r.id).filter(x => got.some(g => g.id === x)).sort(), [id(701), id(703)], 'and the list has each of them')
await asSystem()
await q(`UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1`, [id(601)])
check((await read()).minutes.map(x => x.id), [id(703)], 'a deleted task’s minutes set no date')

// ── Key dates and holidays ──────────────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q(`INSERT INTO public.mkt_key_dates (sub_id, day, name, short, yearly) VALUES ($1, '2020-12-12', 'Birthday', 'Bday', true), ($1, '2026-12-20', 'Stock take', NULL, false), ($1, '2026-11-20', 'Gone by', NULL, false),
           ($1, '2027-06-01', 'Later', NULL, true)`, [CAR])
await q(`INSERT INTO public.att_holidays (day, name, kind, states, deleted_at) VALUES ('2026-12-25', 'Christmas', 'gazetted', NULL, NULL), ('2026-12-11', 'Sultan of Selangor', 'gazetted', 'Selangor', NULL),
           ('2026-12-26', 'Penang only', 'gazetted', 'Penang', NULL), ('2026-11-08', 'Before', 'gazetted', NULL, NULL), ('2026-12-28', 'Taken off', 'gazetted', NULL, now())`)
const days = await read()
check(days.keyDates.map(k => [k.day, k.name, k.short, k.yearly, k.sub === CAR]), [['2020-12-12', 'Birthday', 'Bday', true, true], ['2026-12-20', 'Stock take', null, false, true]], 'a key date in it, and one that comes back every year from a day before its end')
check(days.holidays, [{ day: '2026-12-11', name: 'Sultan of Selangor' }, { day: '2026-12-25', name: 'Christmas' }], 'the holidays the office keeps')
check((await read('2026-11-01', '2026-11-30')).holidays, [{ day: '2026-11-08', name: 'Before' }], 'as far back as it is asked')
await asSystem()
await q(`UPDATE public.mkt_subsidiaries SET active = false WHERE id = $1`, [CAR])
check((await read()).keyDates, [], 'a company taken off the list keeps its dates to itself')

m.done('marketing calendar v2')
