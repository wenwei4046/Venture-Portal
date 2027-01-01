// Local PostgreSQL regression for 20270103010000 (2027-01-02, the CRM's number is told, not asked for — PR 5 of the database's
// lightening). The tables are production's shapes, cut to the columns the ping and the number read; crm_me(), crm_my_shares(),
// crm_my_unread(), crm_brand_of(), crm_my_brands() and auth.uid() are production's bodies of 2027-01-02 (md5-checked), over a stand-in
// for the permission cells (who holds CRM · View) and for a person's brands. Realtime is a stand-in: realtime.send() writes down what it
// would broadcast.
//
// What is under test: whoever's own number moves is told once a statement, on their own channel, with nothing but that — and nobody else:
// not whoever may read every customer, not whoever hid the chat; whoever lost the CRM or the brand hears nothing from the next message on,
// and hears again once it is back; a send that fails never stops the message; whoever wrote is still who they were afterwards; the
// function is nobody's to call. Then six hundred random changes: everybody whose number moved was told, and nobody but the
// people the chat is or was given to, or shared with. No live I/O.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const IR = '1438056256053876', DC = '1422533724269131'

// Production's bodies, whole: [name, arguments, returns, how, body, md5(prosrc)].
const PRODUCTION = [
  ['crm_me', '', 'uuid', 'language sql stable security definer', `
  select case when public.crm_can('view', 'own') then coalesce(
    (select s.id from users u join hr_staff_costs s on s.user_id = u.id
      where u.id = auth.uid() and u.is_active and s.status = 'active'
      limit 1),
    (select s.id from hr_staff_costs s join crm_role_map m on m.title_id = s.title_id
      where m.crm_role = 'boss' and s.status = 'active'
        and exists (select 1 from users u where u.id = auth.uid() and u.is_active and u.role = 'principal')
      order by s.id
      limit 1)
  ) end
`, '17733161ca9b4f7435deb398993dcdb5'],
  ['crm_my_shares', '', 'setof uuid', 'language sql stable security definer', `
  select contact_id from crm_contact_shares where staff_id = crm_me()
`, 'cd81631f52c84222908830d32d5887f1'],
  ['crm_my_unread', '', 'integer', 'language sql stable', `
  select coalesce(sum(c.unread), 0)::integer
  from public.crm_contacts c
  where c.unread > 0
    and (c.assigned_to = (select public.crm_me()) or c.id in (select public.crm_my_shares()))
    and not exists (
      select 1 from public.crm_contact_prefs p
      where p.contact_id = c.id and p.staff_id = (select public.crm_me()) and p.hidden
    );
`, 'eaefc6ee30e06aca6efc4ee1a7cab9ec'],
]
const md5 = s => createHash('md5').update(s).digest('hex')

await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema auth;
  -- Supabase's own: the claim by itself first, then the whole token.
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  create table public.users (id uuid primary key, is_active boolean not null default true, role text);
  create table public.titles (id uuid primary key, name text);
  create table public.hr_staff_costs (id uuid primary key, employee_name text, user_id uuid unique, title_id uuid, status text not null default 'active');
  create table public.crm_role_map (title_id uuid primary key, crm_role text not null);
  create table public.crm_contacts (id uuid primary key, account_id text, name text, assigned_to uuid, unread integer not null default 0, last_reply_at timestamptz);
  create table public.crm_contact_shares (contact_id uuid, staff_id uuid, primary key (contact_id, staff_id));
  create table public.crm_contact_prefs (staff_id uuid, contact_id uuid, hidden boolean not null default false, muted boolean not null default false, primary key (staff_id, contact_id));
  -- Who holds CRM · View (the matrix's cell), and who sees everybody's.
  create table public.t_cells (uid uuid primary key, view boolean not null default true, sees_all boolean not null default false);
  create table public.t_brand_off (uid uuid, brand text);
  create function public.crm_can(p_action text, p_scope text default 'own') returns boolean language plpgsql stable security definer as $$
  begin return coalesce((select t.view and (p_scope = 'own' or t.sees_all) from public.t_cells t where t.uid = auth.uid()), false); end $$;
  create function public.crm_brand_of(p_account text) returns text language plpgsql immutable as $$
  begin return case p_account when '${IR}' then 'conts' when '${DC}' then 'dc' end; end $$;
  create function public.crm_my_brands() returns text[] language plpgsql stable security definer as $$
  begin return array(select b from unnest(array['conts', 'dc']) b where not exists (select 1 from public.t_brand_off o where o.uid = auth.uid() and o.brand = b)); end $$;

  create schema realtime;
  create table realtime.sent (n serial primary key, payload jsonb, event text, topic text, private boolean);
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language plpgsql as $$
  begin
    if current_setting('test.realtime_down', true) = 'yes' then raise exception 'realtime is down'; end if;
    insert into realtime.sent (payload, event, topic, private) values (payload, event, topic, private);
  end $$;
`)
for (const [name, args, returns, how, body, sum] of PRODUCTION) {
  check(md5(body), sum, `${name} is production's`)
  await db.exec(`create function public.${name}(${args}) returns ${returns} ${how} set search_path = public as $f$${body}$f$`)
}
// What a customer's row lets whoever read: everybody's for whoever sees all, else one's own and those shared; of a brand one holds.
await db.exec(`
  alter table public.crm_contacts enable row level security;
  create policy crm_contacts_read on public.crm_contacts for select to authenticated using (crm_me() is not null
    and (public.crm_can('view', 'all') or assigned_to = (select public.crm_me()) or id in (select public.crm_my_shares())));
  create policy crm_contacts_brand on public.crm_contacts as restrictive for select to authenticated using (crm_brand_of(account_id) is null or crm_brand_of(account_id) = any (crm_my_brands()));
  grant select, insert, update on all tables in schema public to authenticated;
  grant select on public.crm_contact_shares, public.crm_contact_prefs to authenticated;
`)

// Ann and Amir sell; Peter directs and sees everybody's; the Boss has a login of their own and the Principal's shared one stands for
// them too; Zed sells with no login; Fay has left.
const PEOPLE = { ann: ['rs', true], amir: ['rs', true], peter: ['hod', true], boss: ['boss', true], zed: ['rs', false], fay: ['rs', true] }
const U = {}, S = {}
let n = 0
for (const role of ['rs', 'hod', 'boss']) {
  await q(`insert into titles values ($1, $2)`, [id(900 + n), role])
  await q(`insert into crm_role_map values ($1, $2)`, [id(900 + n++), role])
}
const title = role => id(900 + ['rs', 'hod', 'boss'].indexOf(role))
n = 0
for (const [who, [role, login]] of Object.entries(PEOPLE)) {
  n++
  S[who] = id(100 + n)
  if (login) { U[who] = id(200 + n); await q(`insert into users values ($1, true, $2)`, [U[who], who === 'boss' ? 'principal' : 'revenue_member']) }
  await q(`insert into hr_staff_costs values ($1, $2, $3, $4, $5)`, [S[who], who, login ? U[who] : null, title(role), who === 'fay' ? 'resigned' : 'active'])
}
U.principal = id(299)
await q(`insert into users values ($1, true, 'principal')`, [U.principal])
for (const [who, uid] of Object.entries(U)) await q(`insert into t_cells values ($1, true, $2)`, [uid, ['peter', 'boss', 'principal'].includes(who)])
const nameOf = Object.fromEntries(Object.entries(U).map(([k, v]) => [v, k]))

const MIGRATION = (await readFile(new URL('../../supabase/migrations/20270103010000_crm_unread_told.sql', import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
await db.exec(MIGRATION)
// Twice: run again, it changes nothing.
await db.exec(MIGRATION)

const as = async (who, sql, params = []) => {
  await db.exec(`set request.jwt.claims = '${JSON.stringify({ sub: U[who], role: 'authenticated' })}'; set role authenticated`)
  try { return await q(sql, params) } finally { await db.exec(`reset role; reset request.jwt.claims`) }
}
const numbers = async () => Object.fromEntries(await Promise.all(Object.keys(U).map(async who => [who, 0])).then(async all => {
  for (const e of all) e[1] = (await as(e[0], `select public.crm_my_unread() as n`))[0].n
  return all
}))
let seen = 0
/** Who was told since the last look: one message a person a statement, on their own private channel, saying nothing. */
const told = async () => {
  const rows = await q(`select topic, event, private, payload from realtime.sent where n > $1 order by n`, [seen])
  seen = (await q(`select coalesce(max(n), 0) as n from realtime.sent`))[0].n
  return rows.map(r => {
    assert.equal(r.private, true, 'a private channel')
    assert.equal(r.event, 'crm')
    assert.deepEqual(Object.keys(r.payload), ['at'], 'it carries only its moment: no name, no number, no word')
    return nameOf[r.topic.replace(/^bell:/, '')] ?? r.topic
  }).sort()
}
let c = 0
const customer = async (who, unread = 0, account = IR) => {
  const cid = id(1000 + ++c)
  await q(`insert into crm_contacts (id, account_id, name, assigned_to, unread) values ($1, $2, $3, $4, $5)`, [cid, account, `Customer ${c}`, who ? S[who] : null, unread])
  return cid
}
const message = cid => q(`update crm_contacts set unread = unread + 1 where id = $1`, [cid])

// ── 1. A message in, read, handed on ──
const ali = await customer('ann', 1)
check(await told(), ['ann'], 'a new customer who wrote: whoever they were given to')
await customer('ann')
check(await told(), [], 'a new customer with nothing to read: nobody')
await message(ali)
check(await told(), ['ann'], 'another message: Ann alone — not Peter, nor the Boss, who may read every customer')
await q(`update crm_contacts set last_reply_at = now(), name = 'Ali' where id = $1`, [ali])
check(await told(), [], 'a reply, a name: nobody’s number moved')
await q(`update crm_contacts set assigned_to = $2 where id = $1`, [ali, S.amir])
check(await told(), ['amir', 'ann'], 'handed on with messages to read: off hers, on his')
await q(`update crm_contacts set unread = 0 where id = $1`, [ali])
check(await told(), ['amir'], 'read: his number, on his other phone too')
await q(`update crm_contacts set assigned_to = $2 where id = $1`, [ali, S.ann])
check(await told(), [], 'handed on with nothing to read: nobody’s number moved')
await message(await customer(null))
check(await told(), [], 'a customer nobody has yet: nobody')
const zeds = await customer('zed', 3), fays = await customer('fay', 3)
await message(zeds); await message(fays)
check(await told(), [], 'somebody with no login, somebody who has left: nobody')

// ── 2. One message a person a statement ──
const many = []
for (let i = 0; i < 5; i++) many.push(await customer('ann', 2))
many.push(await customer('amir', 2))
await told()
await q(`update crm_contacts set unread = 0 where id = any ($1)`, [many])
check(await told(), ['amir', 'ann'], 'six chats read at once, two people: one each')
const both = [await customer('ann', 1), await customer('ann', 1, DC)]
await told()
await q(`update crm_contacts set unread = 0 where id = any ($1)`, [both])
check(await told(), ['ann'], 'two brands’ chats read at once: still one')
await q(`insert into crm_contacts (id, account_id, assigned_to, unread) values ($1, $2, $3, 1) on conflict (id) do update set unread = crm_contacts.unread + 1`, [many[0], IR, S.ann])
check(await told(), ['ann'], 'a customer who wrote again, as the webhook writes it: once')

// ── 3. Shared with somebody, hidden by somebody ──
await q(`insert into crm_contact_shares values ($1, $2)`, [ali, S.amir])
await message(ali)
check(await told(), ['amir', 'ann'], 'shared with Amir: his number counts it too')
await q(`insert into crm_contact_prefs (staff_id, contact_id, hidden) values ($1, $2, true)`, [S.ann, ali])
await message(ali)
check(await told(), ['amir'], 'hidden by Ann: off her number, so nothing to tell her')
await q(`update crm_contact_prefs set hidden = false, muted = true where staff_id = $1`, [S.ann])
await message(ali)
check(await told(), ['amir', 'ann'], 'muted still counts, and is told: no sound is made here')

// ── 4. The CRM taken away, and a brand ──
await q(`update t_cells set view = false where uid = $1`, [U.ann])
await message(ali)
check([await told(), (await numbers()).ann], [['amir'], 0], 'Ann’s CRM · View taken away: the next message is not told to her')
await q(`update t_cells set view = true where uid = $1`, [U.ann])
await q(`update users set is_active = false where id = $1`, [U.ann])
await message(ali)
check(await told(), ['amir'], 'her login switched off: nothing')
await q(`update users set is_active = true where id = $1`, [U.ann])
await message(ali)
check(await told(), ['amir', 'ann'], 'given back: told again')
const dc = await customer('ann', 1, DC)
check(await told(), ['ann'], 'a customer of the other brand: hers too')
await q(`insert into t_brand_off values ($1, 'dc')`, [U.ann])
await message(dc)
check(await told(), [], 'that brand taken off her: nothing of its customers')
await message(ali)
check(await told(), ['amir', 'ann'], '…and the other brand’s as before')
await q(`delete from t_brand_off where uid = $1`, [U.ann])

// ── 5. The Boss's customers stand on the Principal's shared login too, as their number does ──
const boss = await customer('boss')
await told()
const before = await numbers()
await message(boss)
const after = await numbers()
check(Object.keys(after).filter(w => after[w] !== before[w]).sort(), ['boss', 'principal'], 'the number moves on both of the Boss’s logins')
check(await told(), ['boss', 'principal'], '…and both are told')

// ── 6. A failing send never stops the message, and whoever wrote stays who they were ──
await db.exec(`set test.realtime_down = 'yes'`)
await message(ali)
await db.exec(`reset test.realtime_down`)
check(await told(), [], 'Realtime down: nothing sent')
check((await q(`select unread from crm_contacts where id = $1`, [ali]))[0].unread > 0, true, '…and the message is there')
for (const down of ['no', 'yes']) {
  await db.exec(`begin; set local test.realtime_down = '${down}'; set local request.jwt.claims = '${JSON.stringify({ sub: U.peter })}'`)
  await message(ali)
  check((await q(`select auth.uid() as who`))[0].who, U.peter, `Peter wrote it, and is still Peter for what comes next (Realtime down: ${down})`)
  await db.exec('rollback')
}
await told()

// ── 7. Nobody's to call; each trigger once ──
check((await q(`select prosecdef, has_function_privilege('anon', oid, 'execute') as anon, has_function_privilege('authenticated', oid, 'execute') as session
  from pg_proc where proname = 'crm_unread_ping'`))[0], { prosecdef: true, anon: false, session: false }, 'it runs as its owner, and is not the publishable key’s, nor a session’s')
check((await q(`select tgname from pg_trigger where tgrelid = 'public.crm_contacts'::regclass and not tgisinternal order by 1`)).map(t => t.tgname),
  ['crm_contacts_unread_in', 'crm_contacts_unread_moved'], 'two triggers, each once')
check(/publication/i.test(MIGRATION.replace(/--[^\n]*/g, '')), false, 'what the pages open before this listen to is left as it is')

// ── 8. Six hundred changes, thrown by dice ──
let seed = 20270102
const dice = k => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % k }
const ids = (await q(`select id from crm_contacts order by id`)).map(r => r.id)
const owners = [S.ann, S.amir, S.peter, S.boss, S.zed, null]
let last = await numbers(), pings = 0, moves = 0
for (let i = 0; i < 600; i++) {
  const cid = ids[dice(ids.length)], other = ids[dice(ids.length)]
  const involved = async () => (await q(`select assigned_to as s from crm_contacts where id = any ($1) union select staff_id from crm_contact_shares where contact_id = any ($1)`, [[cid, other]])).map(r => r.s)
  const was = await involved()
  const what = dice(10)
  if (what < 4) await message(cid)
  else if (what < 6) await q(`update crm_contacts set unread = 0 where id = any ($1)`, [[cid, other]])
  else if (what === 6) await q(`update crm_contacts set assigned_to = $2 where id = $1`, [cid, owners[dice(owners.length)]])
  else {
    // Not a change of a customer's row: a share, a chat hidden, a CRM taken or given. It moves numbers by itself, and is not told
    // (as before): each is read as the app is opened or looked at again.
    if (what === 7) await q(dice(2) ? `insert into crm_contact_shares values ($1, $2) on conflict do nothing` : `delete from crm_contact_shares where contact_id = $1 and staff_id = $2`, [cid, owners[dice(4)]])
    else if (what === 8) await q(`insert into crm_contact_prefs (staff_id, contact_id, hidden) values ($1, $2, $3) on conflict (staff_id, contact_id) do update set hidden = excluded.hidden`, [owners[dice(4)], cid, dice(2) === 1])
    else await q(`update t_cells set view = $2 where uid = $1`, [Object.values(U)[dice(4)], dice(3) > 0])
    last = await numbers()
    assert.deepEqual(await told(), [], 'nothing is told of it')
    continue
  }
  const now = await numbers(), heard = await told()
  const moved = Object.keys(now).filter(w => now[w] !== last[w])
  for (const w of moved) assert.ok(heard.includes(w), `${i}: ${w}'s number moved and nobody told them`)
  const may = new Set([...was, ...await involved()].filter(Boolean))
  for (const w of heard) assert.ok(may.has(w === 'principal' ? S.boss : S[w]), `${i}: ${w} was told of a chat that is not theirs`)
  assert.equal(new Set(heard).size, heard.length, 'once a person')
  last = now; pings += heard.length; moves += moved.length
}
check(moves > 300 && pings < moves * 1.2, true, `${moves} numbers moved, ${pings} were told`)

console.log(`crm unread told: ${checks} checks passed (${moves} numbers moved by dice, ${pings} told)`)
