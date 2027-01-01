// Local PostgreSQL regression for 20270103050000 — everything a CRM screen reads but its chats, in one question (2027-01-02,
// PR 8 of the database's lightening; it was 29 in the same moment).
//
// The migration runs VERBATIM, twice, over tables of production's columns under production's read policies (2027-01-02); who
// one is and whom one sees are stand-ins, and so are the seven functions it calls, each answering whom it was asked by. Under
// test: for a salesperson, another one, whoever sees everybody, and somebody outside the CRM, crm_rest() answers what the 29
// questions of before answer them, list by list, row by row and in the same order, each question asked as the app asked it;
// a list longer than PostgREST's 1,000 rows is whole. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`

const ANNA = id(1), BEN = id(2), BOSS = id(3), OUT = id(4)
const STAFF = { [ANNA]: id(11), [BEN]: id(12), [BOSS]: id(13) }

// Production's columns (pg_attribute, 2027-01-02).
const TABLES = {
  crm_ad_assign: 'ad_source_id text, ad_label text, mode text, team_split jsonb, people_mode text, people jsonb, started_at timestamptz, updated_by uuid, updated_at timestamptz, team_modes jsonb, together boolean',
  crm_ad_names: 'ad_source_id text, name text, source text, updated_by uuid, updated_at timestamptz, meta_status text, status_at timestamptz, added_at timestamptz, starts_at timestamptz, ends_at timestamptz, page_id text, page_name text, hidden_at timestamptz',
  crm_appointments: 'id uuid, contact_id uuid, showroom text, start_at timestamptz, minutes integer, state text, created_by uuid, created_at timestamptz, outcome text, reminded_at timestamptz, marked_by uuid, marked_at timestamptz, kind text, meeting_link text, place text, remarks text, type_id text, answers jsonb, key_out_path text, key_out_at timestamptz, key_out_by uuid, key_back_path text, key_back_at timestamptz, key_back_by uuid, won_quote_path text, won_quote_name text, won_slip_path text, won_slip_name text',
  crm_auto_replies: 'staff_id uuid, settings jsonb, updated_at timestamptz',
  crm_contact_labels: 'label_id uuid, contact_id uuid',
  crm_contact_prefs: 'staff_id uuid, contact_id uuid, pinned boolean, muted boolean, hidden boolean, blocked boolean, pinned_message_id uuid, updated_at timestamptz, marked_unread boolean',
  crm_contact_shares: 'contact_id uuid, staff_id uuid, invited_by uuid, joined_at timestamptz',
  crm_events: 'id bigint, kind text, contact_id uuid, actor uuid, owner uuid, data jsonb, at timestamptz',
  crm_forms: 'id uuid, name text, sections jsonb, sort_order integer, created_by uuid, updated_by uuid, created_at timestamptz, updated_at timestamptz, kind text, sub_department_id uuid',
  crm_fulltime_rules: 'tl_id uuid, mode text, days integer[], vals jsonb, updated_by uuid, updated_at timestamptz',
  crm_invites: 'id uuid, kind text, contact_id uuid, contact_name text, from_staff uuid, to_staff uuid, state text, created_at timestamptz, decided_at timestamptz',
  crm_labels: 'id uuid, staff_id uuid, name text, color text, sort_order integer, created_at timestamptz',
  crm_message_hides: 'staff_id uuid, message_id uuid, hidden_at timestamptz',
  crm_message_stars: 'staff_id uuid, message_id uuid, starred_at timestamptz',
  crm_notes: 'id uuid, contact_id uuid, body text, author uuid, created_at timestamptz',
  crm_partner_bookings: 'id uuid, ref text, partner text, showroom text, start_at timestamptz, minutes integer, state text, booker_name text, booker_phone text, customer_name text, customer_phone text, info jsonb, remarks text, booker_note text, created_at timestamptz, updated_at timestamptz, cancelled_by text',
  crm_quick_replies: 'id uuid, staff_id uuid, shortcut text, message text, sort_order integer',
  crm_showrooms: 'id text, name text, active boolean, sort_order integer, created_by uuid, created_at timestamptz, address text, slots text[], cap integer, weekly integer[], blocks jsonb, photo_path text, map_google text, map_waze text, remarks text, deleted_at timestamptz, key_handover boolean, sub_department_id uuid',
  crm_staff: 'staff_id uuid, full_time boolean, updated_by uuid, updated_at timestamptz, locked boolean, paused boolean, up_next boolean',
  crm_staff_leave: 'id uuid, staff_id uuid, starts_on date, ends_on date, note text, created_by uuid, created_at timestamptz, told_at timestamptz, from_at timestamptz, to_at timestamptz, reason text',
  crm_staff_prefs: 'staff_id uuid, notifs_seen_at timestamptz, notif_read text[], notif_deleted text[], recent_emoji text[], ui_prefs jsonb',
  crm_templates: 'id uuid, name text, channel text, body text, status text, is_on boolean, meta_name text, meta_id text, language text, category text, reject_reason text, created_by uuid, updated_by uuid, created_at timestamptz, updated_at timestamptz, source text, parts jsonb, header_path text, header_mime text, header_name text, sub_department_id uuid, group_ids text[]',
}
// …and its read policies.
const ME = 'staff_id = (SELECT crm_me())', THEIRS = 'contact_id IN (SELECT crm_contacts.id FROM crm_contacts)', IN_CRM = '(SELECT crm_me()) IS NOT NULL'
const LINE = 'SELECT l.staff FROM crm_my_lines() l(brand, staff)'
const POLICIES = {
  crm_ad_assign: ['(SELECT crm_my_role()) IS NOT NULL'],
  crm_ad_names: [IN_CRM],
  crm_appointments: [THEIRS],
  crm_auto_replies: [ME, '(SELECT crm_sees_all())'],
  crm_contact_labels: ['label_id IN (SELECT crm_labels.id FROM crm_labels WHERE crm_labels.staff_id = (SELECT crm_me()))'],
  crm_contact_prefs: [ME],
  crm_contact_shares: [`${ME} OR ${THEIRS}`],
  crm_events: [THEIRS, "kind = 'up_next' AND (SELECT crm_sees_all())"],
  crm_forms: [IN_CRM],
  crm_fulltime_rules: [`(SELECT crm_sees_all()) OR tl_id IN (${LINE})`],
  crm_invites: [`(SELECT crm_sees_all()) OR from_staff = (SELECT crm_me()) OR to_staff = (SELECT crm_me()) OR from_staff IN (${LINE}) OR to_staff IN (${LINE})`],
  crm_labels: [ME], crm_message_hides: [ME], crm_message_stars: [ME],
  crm_notes: [THEIRS],
  crm_partner_bookings: [IN_CRM],
  crm_quick_replies: [ME],
  crm_showrooms: ['(SELECT crm_my_role()) IS NOT NULL'],
  crm_staff: [`(SELECT crm_sees_all()) OR staff_id IN (${LINE})`],
  crm_staff_leave: [IN_CRM],
  crm_staff_prefs: [ME],
  crm_templates: ["(SELECT crm_sees_all()) OR (status = 'approved' AND is_on AND (SELECT crm_my_role()) IS NOT NULL)"],
}
// The questions the app asked until this day (crm-actions.ts › readRest), under the names it gave the answers.
const ASKED = {
  visits: ['crm_appointments', 'id, contact_id, showroom, start_at, minutes, state, outcome, reminded_at, kind, meeting_link, place, remarks, type_id, answers, key_out_path, key_out_at, key_out_by, key_back_path, key_back_at, key_back_by, won_quote_path, won_quote_name, won_slip_path, won_slip_name'],
  rooms: ['crm_showrooms', 'id, name, active, sort_order, address, slots, cap, weekly, blocks, photo_path, map_google, map_waze, remarks, deleted_at, key_handover, sub_department_id'],
  prefs: ['crm_contact_prefs', 'contact_id, pinned, muted, hidden, blocked, pinned_message_id, marked_unread'],
  hides: ['crm_message_hides', 'message_id'],
  stars: ['crm_message_stars', 'message_id'],
  labels: ['crm_labels', 'id, name, color, sort_order'],
  contactLabels: ['crm_contact_labels', 'label_id, contact_id'],
  quickReplies: ['crm_quick_replies', 'id, shortcut, message, sort_order'],
  autoReplies: ['crm_auto_replies', 'staff_id, settings'],
  invites: ['crm_invites', 'id, kind, contact_id, contact_name, from_staff, to_staff, state, created_at, decided_at', 'ORDER BY created_at DESC LIMIT 200'],
  shares: ['crm_contact_shares', 'contact_id, staff_id, invited_by, joined_at'],
  staffPrefs: ['crm_staff_prefs', 'notifs_seen_at, notif_read, notif_deleted, recent_emoji, ui_prefs'],
  staff: ['crm_staff', 'staff_id, locked, up_next', 'WHERE locked = true OR up_next = true'],
  adRules: ['crm_ad_assign', 'ad_source_id, ad_label, mode, team_split, people_mode, people, started_at, team_modes, together'],
  adNames: ['crm_ad_names', 'ad_source_id, name, source, meta_status, status_at, added_at, starts_at, ends_at, page_id, page_name, hidden_at'],
  ftRules: ['crm_fulltime_rules', 'tl_id, mode, days, vals'],
  templates: ['crm_templates', 'id, name, channel, body, status, is_on, meta_name, language, reject_reason, category, source, parts, header_path, header_name, sub_department_id, group_ids', 'ORDER BY created_at'],
  forms: ['crm_forms', 'id, name, sections, sort_order, kind, sub_department_id'],
  notes: ['crm_notes', 'id, contact_id, body, author, created_at', 'ORDER BY created_at DESC, id'],
  leaves: ['crm_staff_leave', 'id, staff_id, starts_on, ends_on, note, from_at, to_at, reason', `WHERE ends_on >= $DAY ORDER BY starts_on`],
  partnerBookings: ['crm_partner_bookings', 'id, ref, partner, showroom, start_at, minutes, state, booker_name, booker_phone, customer_name, customer_phone, info, remarks, booker_note, created_at', `WHERE start_at >= $SINCE ORDER BY start_at, id`],
  upNextEvents: ['crm_events', 'id, at, actor, data', "WHERE kind = 'up_next' ORDER BY at DESC LIMIT 500"],
}
const CALLED = { people: 'crm_people', can: 'crm_my_can', roomDrafts: 'crm_showroom_drafts_read', partnerLinks: 'crm_partner_links_read', settings: 'crm_settings_read', apptTypes: 'crm_appt_types_read', orders: 'crm_sales_orders' }

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TABLE hr_staff_costs(id uuid, user_id uuid, boss boolean);
    INSERT INTO hr_staff_costs VALUES ${Object.entries(STAFF).map(([u, s]) => `('${s}', '${u}', ${u === BOSS})`).join(', ')};
    CREATE FUNCTION crm_me() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT id FROM public.hr_staff_costs WHERE user_id = auth.uid() $$;
    CREATE FUNCTION crm_my_role() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT CASE WHEN boss THEN 'boss' ELSE 'rs' END FROM public.hr_staff_costs WHERE user_id = auth.uid() $$;
    CREATE FUNCTION crm_sees_all() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT coalesce((SELECT boss FROM public.hr_staff_costs WHERE user_id = auth.uid()), false) $$;
    CREATE FUNCTION crm_my_lines() RETURNS TABLE(brand text, staff uuid) LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT 'conts', public.crm_me() WHERE public.crm_me() IS NOT NULL $$;
    CREATE TABLE crm_contacts(id uuid PRIMARY KEY, assigned_to uuid);
    INSERT INTO crm_contacts VALUES ('${id(101)}', '${STAFF[ANNA]}'), ('${id(102)}', '${STAFF[ANNA]}'), ('${id(103)}', '${STAFF[BEN]}');
    ALTER TABLE crm_contacts ENABLE ROW LEVEL SECURITY;
    CREATE POLICY r ON crm_contacts FOR SELECT TO authenticated USING (assigned_to = (SELECT crm_me()) OR (SELECT crm_sees_all()));
    ${Object.entries(TABLES).map(([t, cols]) => `CREATE TABLE ${t}(${cols}); ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY;`).join('\n')}
    ${Object.entries(POLICIES).flatMap(([t, all]) => all.map((using, i) => `CREATE POLICY r${i} ON ${t} FOR SELECT TO authenticated USING (${using});`)).join('\n')}
    ${Object.entries(CALLED).map(([k, f]) => `CREATE FUNCTION ${f}() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER AS $$ SELECT jsonb_build_object('${k}', auth.uid(), 'boss', public.crm_sees_all()) $$;`).join('\n')}
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
    GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
  `)
  check(Object.keys(POLICIES).sort(), Object.keys(TABLES).sort(), 'every table has its policy')

  // Some of everything, Anna's and Ben's in turn; what the value is matters to nobody, its type does.
  const day = await one(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::text`)
  const value = (at, col, type, n) =>
    ['staff_id', 'tl_id', 'from_staff'].includes(col) ? `'${n % 2 ? STAFF[ANNA] : STAFF[BEN]}'` : col === 'to_staff' ? `'${n % 3 ? STAFF[BEN] : STAFF[ANNA]}'`
      : col === 'contact_id' ? `'${id(101 + n % 3)}'` : col === 'label_id' ? `'${id(5000 + n % 4)}'`
        : col === 'kind' ? `'${n % 2 ? 'up_next' : 'move'}'` : col === 'status' ? `'${n % 3 ? 'approved' : 'draft'}'` : col === 'id' && type === 'uuid' ? `'${id(5000 + n)}'`
          : type === 'uuid' ? `'${id(9000 + 100 * at + n)}'` : type === 'text' ? `'${col} “${at}.${n}” 你好'` : ['integer', 'bigint'].includes(type) ? `${n}` : type === 'boolean' ? `${n % 3 !== 0}`
            : type === 'timestamptz' ? (n % 4 === 3 && /^(reminded|hidden|deleted|added|decided|key)/.test(col) ? 'NULL' : `'${day}T03:04:05.678901Z'::timestamptz - interval '${n} hours'`)
              : type === 'date' ? `'${day}'::date - ${n}` : type === 'jsonb' ? `'{"n": ${n}, "b": [1.50, "x"]}'` : type === 'text[]' ? `'{a,"b ${n}"}'` : type === 'integer[]' ? '\'{1,2}\'' : assert.fail(`${col} ${type}`)
  for (const [at, [t, cols]] of Object.entries(TABLES).entries()) {
    const split = cols.split(', ').map(c => c.split(' '))
    for (let n = 1; n <= 9; n++) await db.exec(`INSERT INTO ${t} VALUES (${split.map(([col, type]) => value(at, col, type, n)).join(', ')})`)
  }
  // Past each limit and each window: Anna's 1,200 pinned chats, 205 more invitations of hers, 505 actions of Up next, a leave and a
  // partner's booking on either side of the day they are read from.
  await db.exec(`
    INSERT INTO crm_contact_prefs(staff_id, contact_id, pinned) SELECT '${STAFF[ANNA]}', gen_random_uuid(), true FROM generate_series(1, 1200);
    INSERT INTO crm_invites(id, kind, from_staff, to_staff, created_at) SELECT gen_random_uuid(), 'move', '${STAFF[ANNA]}', '${STAFF[BEN]}', now() - n * interval '1 minute' FROM generate_series(1, 205) n;
    INSERT INTO crm_events(id, kind, at, data) SELECT 1000 + n, 'up_next', now() - n * interval '1 minute', '{}' FROM generate_series(1, 505) n;
    INSERT INTO crm_staff_leave(id, starts_on, ends_on, note) VALUES ('${id(7001)}', '${day}'::date - 410, '${day}'::date - 400, 'in'), ('${id(7002)}', '${day}'::date - 410, '${day}'::date - 401, 'out');
    INSERT INTO crm_partner_bookings(id, start_at, ref) VALUES ('${id(7003)}', now() - interval '61 days 23 hours', 'in'), ('${id(7004)}', now() - interval '62 days 1 hour', 'out');
  `)

  const migration = (await readFile(new URL('../../supabase/migrations/20270103050000_crm_rest_in_one.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
  await db.exec(migration)
  await db.exec(migration)
  checks++

  /** Asked as one of them, the way PostgREST does. */
  const as = async (user, f) => {
    await db.exec(`SET test.uid = '${user}'; SET ROLE authenticated`)
    try { return await f() } finally { await db.exec('RESET ROLE; RESET test.uid') }
  }
  const before = user => as(user, async () => {
    const out = {}
    for (const [k, f] of Object.entries(CALLED)) out[k] = await one(`SELECT ${f}()`)
    for (const [k, [table, columns, tail = '']] of Object.entries(ASKED)) {
      const sql = tail.replace('$DAY', `'${day}'::date - 400`).replace('$SINCE', `now() - interval '62 days'`)
      out[k] = await one(`SELECT coalesce(json_agg(t), '[]') FROM (SELECT ${columns} FROM ${table} ${sql}) t`)
    }
    return out
  })
  const rest = user => as(user, () => one('SELECT crm_rest()'))

  const size = {}
  for (const [name, user] of Object.entries({ ANNA, BEN, BOSS, OUT })) {
    const was = await before(user), is = await rest(user)
    check(Object.keys(is).sort(), [...Object.keys(ASKED), ...Object.keys(CALLED)].sort(), `${name}: the same 29 answers by name`)
    for (const k of Object.keys(was)) check(is[k], was[k], `${name}: ${k}`)
    size[name] = Object.fromEntries(Object.keys(ASKED).map(k => [k, is[k].length]))
  }
  // That the world tells them apart: else the same answer for all would pass.
  check(Object.values(size.OUT).every(n => n === 0), true, 'somebody outside the CRM gets nothing of any list')
  check([size.ANNA.labels, size.BEN.labels, size.BOSS.labels], [5, 4, 0], "one's own labels")
  check([size.ANNA.visits, size.BEN.visits, size.BOSS.visits], [6, 3, 9], "one's own customers' visits; everybody's")
  check([size.ANNA.templates, size.BOSS.templates], [6, 9], 'the approved templates that are on; every one')
  check([size.ANNA.upNextEvents, size.BOSS.upNextEvents], [4, 500], "Up next's actions: the newest 500")
  check([size.ANNA.prefs, size.ANNA.invites], [1205, 200], 'a long list whole, and the newest 200 invitations')
  const boss = await rest(BOSS)
  check([boss.leaves.some(l => l.note === 'in'), boss.leaves.some(l => l.note === 'out')], [true, false], 'a leave that ended 400 days ago, not 401')
  check([boss.partnerBookings.some(b => b.ref === 'in'), boss.partnerBookings.some(b => b.ref === 'out')], [true, false], "62 days of partners' bookings")

  // ── Who may, and as whom ──
  const [fn] = await q(`SELECT provolatile, prosecdef FROM pg_proc WHERE oid = 'public.crm_rest()'::regprocedure`)
  check(fn, { provolatile: 's', prosecdef: false }, 'it writes nothing, and runs as whoever asks')
  check([await one(`SELECT has_function_privilege('anon', 'public.crm_rest()', 'EXECUTE')`), await one(`SELECT has_function_privilege('authenticated', 'public.crm_rest()', 'EXECUTE')`)], [false, true], 'not for the publishable key')

  console.log(`PASS: ${checks} checks of the CRM's one question against the 29 it stands for. Production's columns and read policies, the real migration 20270103050000 (twice); synthetic rows. No live database connection.`)
} finally {
  await db.close()
}
