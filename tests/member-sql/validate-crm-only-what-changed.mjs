// Local PostgreSQL regression for 20261225050500 (a CRM screen reads only what changed — the owner, 2026-12-25: "WhatsApp 那些
// 怎么办？它那些聊天记录不是会越滚越多"). The migration runs VERBATIM, twice, over stand-in tables of the names it watches and
// production's three row policies on customers, messages and events. Under test: the stamps stand still while nothing is
// written, and move with an insert, an update and a delete of every table watched, in the part that table belongs to; one's
// own lists by one's own rows; a login's "last seen" moves nothing; the rows written since a look are those and no others,
// under the reader's own policies; which customers one sees, as the screen counts them (crm-sync.ts › seenOf); and who may
// ask at all. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `${(v * 2654435761 % 4294967296).toString(16).padStart(8, '0')}-0000-4000-8000-${String(v).padStart(12, '0')}`

const OWN = ['crm_contact_prefs', 'crm_message_hides', 'crm_message_stars', 'crm_labels', 'crm_quick_replies', 'crm_staff_prefs']
const REST = ['crm_appointments', 'crm_showrooms', 'crm_showroom_drafts', 'crm_templates', 'crm_forms', 'crm_notes', 'crm_invites', 'crm_contact_shares', 'crm_contact_labels',
  'crm_auto_replies', 'crm_ad_assign', 'crm_ad_names', 'crm_fulltime_rules', 'crm_partner_links', 'crm_partner_bookings', 'crm_staff_leave']
const ACCESS = ['titles', 'crm_role_map', 'crm_staff', 'crm_settings', 'crm_sub_settings', 'comm_hierarchy', 'comm_schemes', 'comm_sub_departments', 'comm_sub_department_directors',
  'permission_templates', 'permission_template_grants', 'permission_key_actions', 'permission_cell_keys', 'role_default_permissions', 'title_permissions', 'user_permissions',
  'user_permission_cells', 'user_crm_brands', 'user_sub_department_reach']
const ANNA = id(1), BEN = id(2), OUT = id(3), S_ANNA = id(11), S_BEN = id(12)

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
  end $$;
  create schema if not exists auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.users (id uuid primary key, role text, is_active boolean not null default true, last_seen_at timestamptz);
  create table public.hr_staff_costs (id uuid primary key, user_id uuid, note text);
  create table public.crm_contacts (id uuid primary key, name text, assigned_to uuid, unread int not null default 0);
  create table public.crm_messages (id uuid primary key, contact_id uuid references public.crm_contacts on delete cascade, body text, status text);
  create table public.crm_events (id bigserial primary key, kind text, contact_id uuid);
  ${OWN.map(t => `create table public.${t} (id serial primary key, staff_id uuid, note text);`).join('\n')}
  ${[...REST, ...ACCESS].map(t => `create table public.${t} (id serial primary key, note text);`).join('\n')}
  -- Who may ask, and who they are: what the cells and the chart answer in production.
  create function public.crm_can(p_action text, p_scope text) returns boolean language sql stable as $$ select auth.uid() in ('${ANNA}', '${BEN}') $$;
  create function public.crm_me() returns uuid language sql stable security definer as $$ select id from public.hr_staff_costs where user_id = auth.uid() $$;
  insert into users (id, role) values ('${ANNA}', 'member'), ('${BEN}', 'member'), ('${OUT}', 'member');
  insert into hr_staff_costs (id, user_id) values ('${S_ANNA}', '${ANNA}'), ('${S_BEN}', '${BEN}');
  insert into crm_contacts (id, name, assigned_to) values ('${id(101)}', 'Sam', '${S_ANNA}'), ('${id(102)}', 'Ruxin', '${S_ANNA}'), ('${id(103)}', 'Tan', '${S_BEN}');
  insert into crm_messages (id, contact_id, body) values ('${id(201)}', '${id(101)}', 'one'), ('${id(202)}', '${id(102)}', 'two'), ('${id(203)}', '${id(103)}', 'three');
  insert into crm_events (kind, contact_id) values ('assigned', '${id(101)}'), ('assigned', '${id(103)}');
  alter table crm_contacts enable row level security; alter table crm_messages enable row level security; alter table crm_events enable row level security;
  create policy r on crm_contacts for select to authenticated using (assigned_to = (select public.crm_me()));
  create policy r on crm_messages for select to authenticated using (contact_id in (select crm_contacts.id from crm_contacts));
  create policy r on crm_events for select to authenticated using (contact_id in (select crm_contacts.id from crm_contacts));
  grant usage on schema public, auth to authenticated, anon;
  grant select on crm_contacts, crm_messages, crm_events to authenticated;
`)
const migration = (await readFile(new URL('../../supabase/migrations/20261225050500_crm_only_what_changed.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(migration)
await db.exec(migration)

/** Asked as one of them, the way PostgREST does. */
const as = async (user, f) => {
  await db.exec(`set test.uid = '${user ?? ''}'; set role authenticated`)
  try { return await f() } finally { await db.exec('reset role; reset test.uid') }
}
const refused = async f => { try { await f(); return null } catch (e) { return e.code } }
const pulse = user => as(user, () => one('select crm_pulse()'))
const PARTS = ['contacts', 'messages', 'events', 'rest', 'access']
const moved = (a, b) => PARTS.filter(k => a[k] !== b[k])

// ── Who may ask ──
check(await refused(() => pulse(OUT)), '42501', 'somebody without CRM · View is refused')
check(await refused(() => as(null, () => one('select crm_pulse()'))), '42501', 'nobody signed in is refused')
for (const f of ['crm_pulse()', 'crm_contacts_since(bigint)', 'crm_messages_since(bigint)', 'crm_events_since(bigint)', 'crm_contacts_seen()']) {
  check([await one(`select has_function_privilege('anon', 'public.${f}', 'EXECUTE')`), await one(`select has_function_privilege('authenticated', 'public.${f}', 'EXECUTE')`)], [false, true], `${f}: the publishable key may not call it`)
  check(await one(`select prosecdef from pg_proc where oid = 'public.${f}'::regprocedure`), f === 'crm_pulse()', `${f} runs as ${f === 'crm_pulse()' ? 'its owner' : 'the caller'}`)
  check(await one(`select provolatile from pg_proc where oid = 'public.${f}'::regprocedure`), 's', `${f} writes nothing`)
}

// ── The stamps ──
let was = await pulse(ANNA)
check([was.me, typeof was.tx, Number.isInteger(was.tx)], [ANNA, 'number', true], 'the answer names its reader and the transaction to read on from')
check(moved(was, await pulse(ANNA)), [], 'nothing written, nothing moves')
/** Runs a write and says which parts moved for each reader. */
const after = async sql => { const a = await pulse(ANNA), b = await pulse(BEN); await db.exec(sql); return [moved(a, await pulse(ANNA)), moved(b, await pulse(BEN))] }
for (const [t, part] of [...REST.map(t => [t, 'rest']), ...ACCESS.map(t => [t, 'access'])]) {
  check(await after(`insert into ${t} (note) values ('a')`), [[part], [part]], `${t}: a row added`)
  check(await after(`update ${t} set note = 'b' where note = 'a'`), [[part], [part]], `${t}: a row changed`)
  check(await after(`delete from ${t} where note = 'b'`), [[part], [part]], `${t}: a row taken off`)
}
for (const t of OWN) {
  check(await after(`insert into ${t} (staff_id, note) values ('${S_ANNA}', 'a')`), [['rest'], []], `${t}: one's own row, one's own screen alone`)
  check(await after(`update ${t} set note = 'b' where staff_id = '${S_ANNA}'`), [['rest'], []], `${t}: changed`)
  check(await after(`delete from ${t}`), [['rest'], []], `${t}: taken off`)
}
check(await after(`update users set last_seen_at = now()`), [[], []], 'a login only says when somebody was last seen')
check(await after(`update users set is_active = false where id = '${OUT}'`), [['access'], ['access']], 'an account switched off')
check(await after(`update users set role = 'hr' where id = '${OUT}'`), [['access'], ['access']], 'an account of another kind')
check(await after(`update hr_staff_costs set note = 'x' where id = '${S_BEN}'`), [['access'], ['access']], 'somebody in People')
check(await after(`insert into crm_events (kind, contact_id) values ('up_next', null)`), [['events', 'rest'], ['events', 'rest']], 'an Up next action is on the Audit log')
check(await after(`update crm_contacts set unread = 1 where id = '${id(103)}'`), [['contacts'], ['contacts']], 'a customer, whoever reads them')
check(await after(`insert into crm_messages (id, contact_id, body) values ('${id(204)}', '${id(103)}', 'four')`), [['messages'], ['messages']], 'a message')
check(await after(`update crm_messages set status = status where id = '${id(204)}'`), [['messages'], ['messages']], 'a message written again as it was still says so: a look too many, never one too few')
check(await after(`insert into crm_notes (note) values ('x'); delete from crm_notes where note = 'x'`), [[], []], 'put and taken off between two looks: as it was')

// ── What was written since ──
const since = (user, t, tx) => as(user, async () => (await q(`select id from crm_${t}_since($1) order by id`, [tx])).map(r => r.id))
was = await pulse(ANNA)
check([await since(ANNA, 'contacts', was.tx), await since(ANNA, 'messages', was.tx), await since(ANNA, 'events', was.tx)], [[], [], []], 'nothing since')
await db.exec(`
  update crm_contacts set unread = 2 where id = '${id(101)}'; update crm_contacts set unread = 2 where id = '${id(103)}';
  insert into crm_messages (id, contact_id, body) values ('${id(205)}', '${id(101)}', 'five'), ('${id(206)}', '${id(103)}', 'six');
  update crm_messages set status = 'read' where id = '${id(202)}';
  insert into crm_events (id, kind, contact_id) values (900, 'status', '${id(101)}'), (901, 'status', '${id(103)}')`)
const ids = (...n) => n.map(id).sort()
check(await since(ANNA, 'contacts', was.tx), ids(101), 'her customer that changed — not the one that did not, not somebody else’s')
check(await since(ANNA, 'messages', was.tx), ids(202, 205), 'a new message and one read since, of her customers')
check(await since(ANNA, 'events', was.tx), [900], 'her customers’ events')
check([await since(BEN, 'contacts', was.tx), await since(BEN, 'messages', was.tx), await since(BEN, 'events', was.tx)], [ids(103), ids(206), [901]], 'and his, his')
check(await since(ANNA, 'messages', (await pulse(ANNA)).tx), [], 'looked again: not handed over twice')

// A write that ended before the look but began before an earlier one is in neither lost: the look's `tx` is not above any
// transaction still running. Here every one has ended, so the next to come is at or above it.
const at = await pulse(ANNA)
await db.exec(`begin; update crm_contacts set unread = 3 where id = '${id(102)}'; update crm_contacts set unread = 4 where id = '${id(101)}'; commit`)
check(await since(ANNA, 'contacts', at.tx), ids(101, 102), 'both rows of one transaction')
// Written inside a block that catches errors (its own sub-transaction), as the webhooks' functions do.
const sub = await pulse(ANNA)
await db.exec(`do $$ begin begin update crm_contacts set unread = 5 where id = '${id(102)}'; exception when others then null; end; end $$`)
check(await since(ANNA, 'contacts', sub.tx), ids(102), 'a row written in a sub-transaction')

// ── Whom one sees ──
const seenOf = list => `${list.length}:${list.reduce((a, x) => a + parseInt(x.slice(0, 8), 16), 0)}`
const seen = user => as(user, () => one('select crm_contacts_seen()'))
check([await seen(ANNA), await seen(BEN)], [seenOf([id(101), id(102)]), seenOf([id(103)])], 'counted as the screen counts the customers it holds')
const before = await pulse(ANNA)
await db.exec(`update crm_contacts set assigned_to = '${S_BEN}' where id = '${id(102)}'`)
check([await since(ANNA, 'contacts', before.tx), await seen(ANNA), await since(BEN, 'contacts', before.tx)], [[], seenOf([id(101)]), ids(102)], 'handed over: gone from her list without a word of it to her, and in his')
check(await seen(OUT), '0:0', 'nobody’s customers')

console.log(`crm only what changed: ${checks} checks passed`)
await db.close()
