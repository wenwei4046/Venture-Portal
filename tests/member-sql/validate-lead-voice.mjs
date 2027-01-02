// Local PostgreSQL check of 20270109100000 (2027-01-02 — Lead View: a voice note in words), 20270110110000 (its words put right by a person) and
// 20270110120000 (which the AI is told). Run verbatim, twice, over production's own bodies of the three
// functions it puts a statement into (lead-voice-production.sql, md5 checked) and stand-ins for what they call. Under test: that a voice joins the queue
// whichever way it came, and one from before only when asked for; that each is handed out once, the newest first, and none past the limits; that one that
// failed is tried twice more and no oftener; that what ElevenLabs still has to delete is never forgotten; that the words go with the message, to nobody who
// may not read the chat; and who may change what. No live I/O, no customer's words.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const read = async f => (await readFile(new URL(f, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const B = { home: id(1), carres: id(2) }, C = { one: id(21), two: id(22), other: id(23) }, J = JSON.stringify
const db = new PGlite()
const q = async (text, params = []) => (await db.query(text, params)).rows
const one = async (text, params = []) => Object.values((await q(text, params))[0])[0]
let checks = 0
const check = (is, should, what) => { assert.deepEqual(is, should, what); checks++ }
const refuses = async (text, params, pattern, what) => { await assert.rejects(q(text, params), e => { assert.match(String(e.message), pattern, what); return true }, what); checks++ }

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
  CREATE TABLE public.lead_brands (id uuid PRIMARY KEY, name text NOT NULL);
  INSERT INTO public.lead_brands VALUES ('${B.home}', '2990s'), ('${B.carres}', 'Carres');
  CREATE TABLE public.lead_outlets (id uuid PRIMARY KEY, name text NOT NULL, deleted_at timestamptz);
  INSERT INTO public.lead_outlets VALUES ('${id(31)}', 'Kelana Jaya', NULL), ('${id(32)}', 'Closed Town', now());
  CREATE TABLE public.lead_contacts (id uuid PRIMARY KEY, brand_id uuid NOT NULL, name text NOT NULL DEFAULT '', channel text NOT NULL DEFAULT 'messenger', phone text, last_at timestamptz NOT NULL DEFAULT now(), outlet_by text NOT NULL DEFAULT '', outlet_id uuid, ad_id text);
  INSERT INTO public.lead_contacts (id, brand_id, name, phone) VALUES ('${C.one}', '${B.home}', 'One', '0120000001'), ('${C.two}', '${B.home}', 'Two', '0120000001'), ('${C.other}', '${B.carres}', 'Other', NULL);
  CREATE TABLE public.lead_messages (id bigint PRIMARY KEY, contact_id uuid NOT NULL REFERENCES public.lead_contacts(id) ON DELETE CASCADE, direction text NOT NULL, sender text NOT NULL DEFAULT 'customer', by_name text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '', phone_found text, delivery text NOT NULL DEFAULT 'sent', delivery_error text, buttons jsonb, media_path text, media_mime text, media_url text, media_id text, external_id text, reply_to_mid text, reaction text, their_reaction text, created_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.lead_events (id bigserial PRIMARY KEY, contact_id uuid, what text, actor_name text, at timestamptz DEFAULT now());
  CREATE TABLE public.file_objects (bucket_id text, name text, metadata jsonb, PRIMARY KEY (bucket_id, name));
  CREATE TABLE public.audited (t text PRIMARY KEY, label text, mode text, reason text);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_keys text[] DEFAULT '{}', p_ignore text[] DEFAULT '{}', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.audited VALUES (p_table, p_label, p_mode, p_reason) ON CONFLICT (t) DO UPDATE SET label = EXCLUDED.label, reason = EXCLUDED.reason $$;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p && string_to_array(coalesce(current_setting('test.cells', true), ''), ',') $$;
  CREATE FUNCTION public.lead_need(p_wants text[], p_words text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN
    IF NOT public.has_any_action(p_wants) AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' THEN RAISE EXCEPTION '%', p_words USING ERRCODE = '42501'; END IF;
  END $f$;
  CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
  CREATE FUNCTION public.tab_write_guard_sites(p_sites text[]) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF NOT EXISTS (SELECT 1 FROM unnest(p_sites) s WHERE split_part(s, '|', 1) <> coalesce(current_setting('test.closed', true), '') AND public.has_any_action(ARRAY[split_part(s, '|', 2)])) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
  CREATE FUNCTION public.lead_my_brands() RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT CASE WHEN coalesce(current_setting('test.brands', true), '') <> '' THEN string_to_array(current_setting('test.brands', true), ',')::uuid[] END $$;
  CREATE FUNCTION public.lead_my_outlets() RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT NULL::uuid[] $$;
  CREATE FUNCTION public.lead_outlet_ok(p_scope uuid[], p_by text, p_outlet uuid, p_ad text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p_scope IS NULL $$;
  CREATE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'Somebody'::text $$;
  CREATE FUNCTION public.lead_contact_json(c public.lead_contacts) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('id', c.id, 'name', c.name) $$;
  CREATE FUNCTION public.lead_booking_of(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT NULL::jsonb $$;
  CREATE FUNCTION public.lead_persona_json(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{"mode": "copilot"}'::jsonb $$;
  CREATE FUNCTION public.lead_knowledge_today(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '[]'::jsonb $$;
  CREATE SCHEMA realtime;
  CREATE TABLE realtime.told (n serial, payload jsonb, event text, topic text, private boolean);
  CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF current_setting('test.mute', true) = '1' THEN RAISE EXCEPTION 'realtime is down'; END IF; INSERT INTO realtime.told (payload, event, topic, private) VALUES (payload, event, topic, private); END $f$;
`)
// The table as 20270102200000 made it, by that migration's own words.
const photos = await read('../../supabase/migrations/20270102200000_lead_photos.sql')
await db.exec(photos.slice(photos.indexOf('CREATE TABLE IF NOT EXISTS public.lead_media_words'), photos.indexOf('CREATE OR REPLACE FUNCTION public.lead_photos(p_contact uuid)')))
await db.exec(await read('./lead-voice-production.sql'))
const md5 = fn => one(`SELECT md5(prosrc) FROM pg_proc WHERE proname = $1`, [fn])
check([await md5('lead_thread'), await md5('lead_ai_context'), await md5('lead_ai_earlier')], ['fcb42bb855e14dd2eed3493ff7215127', '883db289a016d3857cad515e7fff988b', 'd0eba084bc443281efe5f25aa75e271f'], 'the three bodies are production’s')

// ── Before it: voices there already, more of one customer than are wanted first ──
const V = '[Voice message]'
const msg = async (n, contact, dir, at, more = {}) => {
  const path = more.path === undefined ? `chat/${contact}/meta-${n}-file.mp4` : more.path
  if (path) await q(`INSERT INTO public.file_objects VALUES ('lead-media', $1, $2) ON CONFLICT DO NOTHING`, [path, J({ size: more.size ?? 45000 })])
  await q(`INSERT INTO public.lead_messages (id, contact_id, direction, sender, body, media_path, media_mime, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, ${at})`, [n, contact, dir, dir === 'in' ? 'customer' : 'page', more.body ?? V, path, more.mime ?? 'video/mp4'])
}
const ago = m => `now() - interval '${m} minutes'`
for (let i = 0; i < 5; i++) await msg(10 + i, C.one, 'in', ago(10000 - i))
for (let i = 0; i < 4; i++) await msg(20 + i, C.one, 'out', ago(9000 - i))
await msg(30, C.other, 'in', ago(8000)); await msg(31, C.one, 'in', ago(7000), { body: '[Photo]', mime: 'image/jpeg' }); await msg(32, C.one, 'in', ago(7000), { path: null })

const mig = await read('../../supabase/migrations/20270109100000_lead_voice_words.sql')
await db.exec(mig)
// As on production, where the app's server reaches every table.
await db.exec('GRANT ALL ON public.lead_media_words TO service_role')
const rows = () => q(`SELECT message_id::int AS id, label, tries FROM public.lead_media_words WHERE kind = 'voice' ORDER BY message_id`)
const first = (await rows()).map(r => r.id)
check(first, [12, 13, 14, 22, 23, 30], 'first the newest three of a customer and the newest two of ours in a chat; no photo, and no voice that is not stored')
const bodies = [await md5('lead_thread'), await md5('lead_ai_context'), await md5('lead_ai_earlier')]
await db.exec(mig)
check([(await rows()).map(r => r.id), [await md5('lead_thread'), await md5('lead_ai_context'), await md5('lead_ai_earlier')]], [first, bodies], 'run again, it changes nothing')
check(await q(`SELECT t, label, mode FROM public.audited ORDER BY t`), [{ t: 'lead_media_words', label: 'Lead View photos and voices in words', mode: 'none' }, { t: 'lead_voice_settings', label: 'Lead View voice notes', mode: 'people' }], 'both have their line in the register')
check(await one('SELECT count(*)::int FROM public.lead_voice_settings'), 1, 'one row of settings'); await refuses('INSERT INTO public.lead_voice_settings (id) VALUES (false)', [], /check/, 'and never a second')

const ALL = 'leads.view,leads.create,leads.manage'
const as = async (cells, { role = 'authenticated', brands = '', claims = '', closed = '' } = {}) => {
  await db.exec('RESET ROLE')
  for (const [k, v] of Object.entries({ 'test.cells': cells, 'test.brands': brands, 'request.jwt.claims': claims, 'test.closed': closed })) await q(`SELECT set_config($1, $2, false)`, [k, v])
  if (role) await db.exec(`SET ROLE ${role}`)
}
const owner = () => as('', { role: null })
const server = () => as('', { role: 'service_role', claims: '{"role": "service_role"}' })
const next = async (n = 4) => one('SELECT public.lead_voice_next($1)', [n])
const ids = r => r.rows.map(x => Number(x.id))
const done = (list, gone = [], trouble = null) => one('SELECT public.lead_voice_done($1::jsonb, $2::text[], $3)', [J(list), gone, trouble])
const row = n => q(`SELECT label, words, tries, usd::float AS usd, seconds::float AS seconds, remote_id, made_by, round(extract(epoch FROM made_at - now()) / 60)::int AS in_minutes FROM public.lead_media_words WHERE message_id = $1`, [n]).then(r => r[0])
const clear = async () => { await owner(); await q(`DELETE FROM public.lead_media_words`); await q(`UPDATE public.lead_voice_settings SET is_on = true, day_rm = 10, month_rm = 50, rm_per_usd = 4.5, older_on = false, trouble = ''`); await q('DELETE FROM realtime.told') }

// ── Who ──
for (const role of ['authenticated', 'anon']) { await as(ALL, { role }); await refuses('SELECT * FROM public.lead_voice_settings', [], /permission denied/, `${role} reaches the settings through the functions alone`) }
for (const role of ['authenticated', 'anon']) { await as(ALL, { role }); for (const fn of ['lead_voice_next()', `lead_voice_done('[]')`, `lead_voice_most('x', 1)`]) await refuses(`SELECT public.${fn}`, [], /permission denied/, `${role} never calls ${fn}`) }
await as(ALL, { role: 'anon' }); for (const fn of ['lead_voice()', `lead_save_voice('{}')`]) await refuses(`SELECT public.${fn}`, [], /permission denied/, 'the publishable key reads no settings')
await as('leads.view,leads.create')
await refuses('SELECT public.lead_voice()', [], /Manage/, 'Voice notes are Manage’s'); await refuses(`SELECT public.lead_save_voice('{"on": false}')`, [], /Manage/, 'and so is changing them')
await as(ALL, { closed: '/leads/settings' }); await refuses(`SELECT public.lead_save_voice('{"on": false}')`, [], /Not open to you/, 'Settings’ unticked box closes the change')

// ── A voice joins the queue, whichever way it came ──
await clear()
await msg(40, C.one, 'in', 'now()'); await msg(41, C.one, 'out', 'now()', { body: '[File] note.ogg', mime: 'audio/ogg' }); await msg(42, C.one, 'in', 'now()', { body: '[Video]' }); await msg(43, C.one, 'in', 'now()', { path: null })
await msg(44, C.one, 'in', ago(6000))
check((await rows()).map(r => r.id), [40, 41], 'a customer’s by its label, whatever its type; ours by its type; no video, none that is not stored yet, none from before')
await q(`INSERT INTO public.file_objects VALUES ('lead-media', 'chat/x/43.mp4', '{"size": 9000}')`); await q(`UPDATE public.lead_messages SET media_path = 'chat/x/43.mp4' WHERE id = 43`)
check((await rows()).map(r => r.id), [40, 41, 43], 'and one the moment it is stored')
await q('ALTER TABLE public.lead_voice_settings RENAME TO hidden'); await msg(45, C.one, 'in', 'now()'); await q('ALTER TABLE public.hidden RENAME TO lead_voice_settings')
check([await one('SELECT count(*)::int FROM public.lead_messages WHERE id = 45'), (await rows()).length], [1, 3], 'a queue that breaks never loses a message')

// ── Handed out once, the newest first ──
await server()
const taken = await next(2)
check(ids(taken), [43, 41], 'the newest first'); check(taken.rows[0], { id: 43, path: 'chat/x/43.mp4', mime: 'video/mp4', brandId: B.home }, 'with where its file is and whose product list to listen with')
check([taken.places, taken.own, taken.left], [['Kelana Jaya'], '', []], 'the showrooms’ names, our own words, and nothing left to delete')
check([ids(await next()), ids(await next())], [[40], []], 'each once')

// ── What was heard ──
await done([{ id: 43, label: 'ok', words: 'I want a ⟦Hongdao⟧ sofa', seconds: 6.5, usd: 0.0005, by: 'scribe_v3', remoteId: 'tr_1' }, { id: 41, label: 'empty', seconds: 1, usd: 0.0001, by: 'scribe_v3' }], [], '')
check(await row(43), { label: 'ok', words: 'I want a ⟦Hongdao⟧ sofa', tries: 1, usd: 0.0005, seconds: 6.5, remote_id: 'tr_1', made_by: 'scribe_v3', in_minutes: 0 }, 'kept, with what it cost')
check((await next()).left, ['tr_1'], 'one ElevenLabs could not delete is asked for again until it is gone')
await done([], ['tr_1']); check([(await next()).left, (await row(43)).remote_id], [[], null], 'then forgotten')
await owner(); check(await q('SELECT payload, event, topic, private FROM realtime.told ORDER BY n'), [{ payload: { chats: [C.one] }, event: 'words', topic: 'leads:inbox', private: true }], 'the open screens are told which chat once, never what was said')
await server(); check(await done([{ id: 43, label: 'ok', words: 'Changed' }, { id: 999, label: 'ok', words: 'x' }, { id: 31, label: 'ok' }]), 0, 'one that is not being listened to takes no words')
check([await done('nothing'), await done(null)], [0, 0], 'nothing handed in, nothing kept')
await refuses('SELECT public.lead_voice_done($1::jsonb)', [J([{ id: 40, label: 'room' }])], /voice_label/, 'how it stands is one of a few words')
await owner(); await q(`SELECT set_config('test.mute', '1', false)`); await server(); check(await done([{ id: 40, label: 'ok', words: 'hello', usd: 0.001 }]), 1, 'kept too while nobody can be told'); await q(`SELECT set_config('test.mute', '', false)`)

// ── One that fails: twice more, later each time, then no more; one that is not its own fault: no try lost ──
await clear(); await msg(50, C.two, 'in', 'now()')
await server(); await next(); await done([{ id: 50, label: 'later' }], [], 'credits')
check([(await row(50)).label, (await row(50)).tries, (await row(50)).in_minutes, ids(await next())], ['wait', 0, 5, []], 'refused for the credits: no try counted, again in five minutes')
await owner(); check(await one('SELECT trouble FROM public.lead_voice_settings'), 'credits', 'and it is said why')
const due = async () => { await owner(); await q(`UPDATE public.lead_media_words SET made_at = now() WHERE message_id = 50`); await server(); return ids(await next()) }
check(await due(), [50], 'taken again'); await done([{ id: 50, label: 'failed', usd: 0.001 }], [], ''); check([(await row(50)).label, (await row(50)).tries, (await row(50)).in_minutes], ['wait', 1, 5], 'one try gone')
check(await due(), [50], 'a second'); await done([{ id: 50, label: 'failed', usd: 0.001 }]); check([(await row(50)).tries, (await row(50)).in_minutes], [2, 180], 'three hours')
check(await due(), [50], 'a third'); await done([{ id: 50, label: 'failed', usd: 0.001 }]); check([(await row(50)).label, (await row(50)).usd], ['failed', 0.003], 'given up, every try’s cost counted'); check(await due(), [], 'and never asked for again')
await owner(); check(await one('SELECT trouble FROM public.lead_voice_settings'), '', 'it answers again')
// A server that went away with one in its hands.
await clear(); await msg(51, C.two, 'in', 'now()'); await server(); await next(); check(ids(await next()), [], 'one in somebody’s hands is nobody else’s')
await owner(); await q(`UPDATE public.lead_media_words SET made_at = now() - interval '6 minutes' WHERE message_id = 51`); await server(); check(ids(await next()), [51], 'until five minutes went by')
await owner(); await q(`UPDATE public.lead_media_words SET tries = 3, made_at = now() - interval '6 minutes' WHERE message_id = 51`); await server(); check([ids(await next()), (await row(51)).label], [[], 'failed'], 'three times is enough')

// ── The limit ──
await clear(); await q('DELETE FROM public.lead_messages WHERE id >= 40')
for (let i = 0; i < 4; i++) await msg(60 + i, C.two, 'in', `now() + interval '${i} seconds'`, { size: 1500 * 3600 })
await q(`UPDATE public.lead_voice_settings SET usd_per_hour = 1, rm_per_usd = 4, day_rm = 10`)
await server(); check(ids(await next(4)), [63, 62], 'an hour each at RM 4: two fit under RM 10, a third does not')
check(ids(await next(4)), [], 'those being listened to are counted before their bill is there')
await done([{ id: 63, label: 'ok', words: 'a', usd: 0.5 }, { id: 62, label: 'ok', words: 'b', usd: 0.5 }]); check(ids(await next(4)), [61], 'the bill came to half: room for one more')
await done([{ id: 61, label: 'ok', words: 'c', usd: 1.4 }]); check(ids(await next(4)), [], 'RM 9.60 spent: no room')
await owner(); await q(`UPDATE public.lead_media_words SET made_at = now() - interval '2 days' WHERE label = 'ok'`); await server()
const sameMonth = await one(`SELECT date_trunc('month', (now() - interval '2 days') AT TIME ZONE 'Asia/Kuala_Lumpur') = date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur')`)
await owner(); await q(`UPDATE public.lead_voice_settings SET month_rm = 12`); await server()
check(ids(await next(4)), sameMonth ? [] : [60], 'tomorrow the day’s limit is whole again; the month’s is not')
await owner(); await q(`UPDATE public.lead_voice_settings SET month_rm = 50`); await server(); check(ids(await next(4)), sameMonth ? [60] : [], 'until it is raised')
await clear(); await msg(64, C.two, 'in', 'now()'); await q('UPDATE public.lead_voice_settings SET is_on = false'); await server(); check(ids(await next()), [], 'switched off, none is taken'); await owner(); check((await rows()).map(r => r.label), ['wait'], 'and it waits')

// ── Settings › Voice notes ──
await clear(); await q('DELETE FROM public.lead_messages WHERE id >= 40')
await msg(70, C.one, 'in', 'now()'); await msg(71, C.other, 'in', 'now()'); await server(); await next(); await done([{ id: 70, label: 'ok', words: 'heard', usd: 0.01, seconds: 3, remoteId: 'tr_9' }, { id: 71, label: 'unclear', words: '⟦hm⟧', usd: 0.01, seconds: 2 }])
await as(ALL)
let page = await one('SELECT public.lead_voice()')
check([page.on, page.dayRm, page.monthRm, page.rmPerUsd, page.spentDay, page.spentMonth, page.waiting, page.undeleted, page.older, page.olderOn, page.trouble], [true, 10, 50, 4.5, 0.09, 0.09, 0, 1, 10, false, ''], 'the limits, what was spent, what waits, what is still to be deleted, and how many older ones there are')
check(page.latest.map(l => [Number(l.id), l.name, l.brand, l.out, l.label, l.words]).sort((a, b) => a[0] - b[0]), [[70, 'One', '2990s', false, 'ok', 'heard'], [71, 'Other', 'Carres', false, 'unclear', '⟦hm⟧']], 'the latest with their words')
await as(ALL, { brands: B.carres }); check((await one('SELECT public.lead_voice()')).latest.map(l => Number(l.id)), [71], 'somebody who handles one brand reads that one’s')
await as(ALL)
page = await one('SELECT public.lead_save_voice($1::jsonb)', [J({ dayRm: 5.5, ownWords: '  PJ, half leather ' })]); check([page.dayRm, page.monthRm, page.ownWords, page.on], [5.5, 50, 'PJ, half leather', true], 'what changed is saved, the rest stays')
for (const [bad, why] of [[{ dayRm: -1 }, /limit/], [{ dayRm: 1001 }, /limit/], [{ monthRm: 'NaN' }, /limit/], [{ rmPerUsd: 0 }, /US dollar/], [{ ownWords: 'x'.repeat(2001) }, /2,000/]]) await refuses('SELECT public.lead_save_voice($1::jsonb)', [J(bad)], why, `refused: ${J(bad).slice(0, 40)}`)
await refuses(`SELECT public.lead_save_voice('[]')`, [], /Nothing/, 'a list is no change')
await owner(); check((await rows()).length, 2, 'no older one yet')
await as(ALL); page = await one(`SELECT public.lead_save_voice('{"older": true}')`); check([page.waiting, page.older, page.olderOn], [10, 0, true], 'the older ones are asked for'); await owner(); check((await rows()).filter(r => r.label === 'wait').length, 10, 'all of them, and none that has its words')
await msg(72, C.two, 'in', ago(99999)); check((await rows()).some(r => r.id === 72), true, 'and one that a chat’s history brings in later')
await msg(73, C.two, 'in', 'now()'); await server(); check(ids(await next(1)), [73], 'whoever writes today still goes first')
await owner(); await q('DELETE FROM realtime.told'); await server(); const old = ids(await next(2)); await done(old.map(n => ({ id: n, label: 'ok', words: 'old' }))); await owner(); check(await one('SELECT count(*)::int FROM realtime.told'), 0, 'an older one’s words tell nobody')

// ── The words go with the message ──
await clear(); await q('DELETE FROM public.lead_messages'); await msg(80, C.one, 'in', ago(3)); await msg(81, C.one, 'in', ago(2), { body: 'hello', path: null }); await msg(82, C.one, 'out', ago(1)); await msg(83, C.two, 'in', ago(1)); await q(`UPDATE public.lead_voice_settings SET older_on = true`)
await q(`INSERT INTO public.lead_media_words (message_id, kind, label, words) VALUES (80, 'voice', 'ok', $1), (82, 'voice', 'wait', ''), (83, 'voice', 'ok', $2) ON CONFLICT (message_id) DO UPDATE SET label = EXCLUDED.label, words = EXCLUDED.words`, ['two seater', 'y'.repeat(900)])
await as('leads.view'); const t = await one('SELECT public.lead_thread($1)', [C.one])
check(t.messages.map(m => [Number(m.id), m.voice ?? null, m.mediaPending]), [[80, { label: 'ok', words: 'two seater' }, false], [81, null, false], [82, { label: 'wait', words: '' }, false]], 'an opened chat has them, both sides’')
await as('leads.view', { brands: B.carres }); check(await one('SELECT public.lead_thread($1)', [C.one]), null, 'and nobody reads a chat that is not theirs')
await as('leads.create'); check((await one('SELECT public.lead_ai_context($1)', [C.one])).messages.map(m => m.voice ?? null), [{ label: 'ok', words: 'two seater' }, null, { label: 'wait', words: '' }], 'the AI reads them')
await as('leads.view'); const before = await one('SELECT public.lead_ai_earlier($1)', [C.one]); check([before[0].messages[0].body, before[0].messages[0].voice.label, before[0].messages[0].voice.words.length], [V, 'ok', 500], 'of the same customer’s other chats too, cut as their messages are')
// A photo's note is not a voice's.
await owner(); await q(`INSERT INTO public.lead_messages (id, contact_id, direction, body, media_path, media_mime) VALUES (84, '${C.one}', 'in', '[Photo]', 'p', 'image/jpeg')`); await q(`INSERT INTO public.lead_media_words (message_id, kind, label, words) VALUES (84, 'photo', 'room', 'A room.')`)
await as('leads.view'); check((await one('SELECT public.lead_thread($1)', [C.one])).messages.at(-1).voice ?? null, null, 'a photo’s note stays the AI’s')
// ── Put right by a person (20270110110000) ──
const corrected = await read('../../supabase/migrations/20270110110000_lead_voice_corrected.sql')
await owner(); await db.exec(corrected); await db.exec(corrected)
await q(`INSERT INTO public.lead_media_words (message_id, kind, label, words) VALUES (80, 'voice', 'unclear', $1) ON CONFLICT (message_id) DO UPDATE SET label = 'unclear', words = EXCLUDED.words`, ['queen ⟦side⟧ ⟦tree⟧ pieces'])
await q(`UPDATE public.lead_voice_settings SET own_words = 'PJ' WHERE id`); await q('DELETE FROM realtime.told')
const put = (id, was, now, listen = '') => one('SELECT public.lead_voice_correct($1, $2, $3, $4)', [id, was, now, listen])
const kept = id => q('SELECT label, words, heard, fixed_by_name AS by, fixed_at IS NOT NULL AS at FROM public.lead_media_words WHERE message_id = $1', [id]).then(r => r[0])
const list = () => one('SELECT own_words FROM public.lead_voice_settings')
await as('leads.edit'); const oneRight = await put(80, 'queen ⟦side⟧ ⟦tree⟧ pieces', 'queen size ⟦tree⟧ pieces')
check(oneRight, { label: 'unclear', words: 'queen size ⟦tree⟧ pieces' }, 'one doubtful word put right, the other stays so')
await as('leads.edit'); const allRight = await put(80, 'queen size ⟦tree⟧ pieces', 'queen size three pieces', 'queen size')
check(allRight, { label: 'ok', words: 'queen size three pieces', ownWords: 'PJ\nqueen size' }, 'nothing doubtful left, and a word to listen for from now on')
await owner(); check(await kept(80), { label: 'ok', words: 'queen size three pieces', heard: 'queen ⟦side⟧ ⟦tree⟧ pieces', by: 'Somebody', at: true }, 'what was heard first stays beside it, with who and when')
check((await q('SELECT payload, event, topic, private FROM realtime.told')).map(r => [r.payload, r.event, r.topic, r.private]), [[{ chats: [C.one] }, 'words', 'leads:inbox', true], [{ chats: [C.one] }, 'words', 'leads:inbox', true]], 'whoever has the chat open is told, without a word of it')
await as('leads.create'); check((await one('SELECT public.lead_ai_context($1)', [C.one])).messages.find(m => m.voice?.words.startsWith('queen')).voice, { label: 'ok', words: 'queen size three pieces' }, 'the AI reads it as it was put right')
await as('leads.manage'); check([await put(80, allRight.words, allRight.words, 'QUEEN SIZE'), await put(80, allRight.words, allRight.words, 'Meranti,\n⟦corner⟧')], [{ label: 'ok', words: allRight.words }, { label: 'ok', words: allRight.words, ownWords: 'PJ\nqueen size\nMeranti corner' }], 'a word once, whatever its letters; one line on the list')
await owner(); await q(`UPDATE public.lead_voice_settings SET own_words = $1 WHERE id`, ['z'.repeat(1995)])
await as('leads.edit'); check([await put(80, allRight.words, 'queen size 3 pieces', 'Meranti'), await put(80, 'queen size 3 pieces', 'queen size 3 pieces', 'x')], [{ label: 'ok', words: 'queen size 3 pieces' }, { label: 'ok', words: 'queen size 3 pieces' }], 'a full list takes no more, and the words are put right all the same; nor does it take a single letter')
await owner(); check((await list()).length, 1995, 'and stays as it is'); await q(`UPDATE public.lead_voice_settings SET own_words = '' WHERE id`)
await as('leads.edit'); check((await put(80, 'queen size 3 pieces', 'queen size 3 pieces', 'PU')).ownWords, 'PU', 'the first word of an empty list')
await as('leads.edit'); await refuses('SELECT public.lead_voice_correct(80, $1, $2)', ['queen size three pieces', 'x'], /since you opened it/, 'not over what somebody else put right')
check(await q(`SELECT 1 FROM pg_proc WHERE proname = 'lead_voice_correct' AND prosrc LIKE '%PT409%' AND prosrc NOT LIKE '%40001%'`).then(r => r.length), 1, 'refused as a conflict, which nothing runs again')
await as('leads.edit'); for (const [was, now] of [['queen size 3 pieces', ' '], ['queen size 3 pieces', 'x'.repeat(8001)]]) await refuses('SELECT public.lead_voice_correct(80, $1, $2)', [was, now], /Nothing to put right/, 'not to nothing, nor to a book')
await refuses('SELECT public.lead_voice_correct(82, $1, $2)', ['', 'x'], /Nothing to put right/, 'not one that is still to be written down')
await refuses('SELECT public.lead_voice_correct(84, $1, $2)', ['A room.', 'x'], /gone/, 'a photo’s note is the AI’s')
await refuses('SELECT public.lead_voice_correct(9999, $1, $2)', ['a', 'x'], /gone/, 'nor one that is not there')
await as('leads.view'); await refuses('SELECT public.lead_voice_correct(80, $1, $2)', ['queen size 3 pieces', 'x'], /Edit/, 'who may only look puts nothing right')
await as('leads.edit', { brands: B.carres }); await refuses('SELECT public.lead_voice_correct(80, $1, $2)', ['queen size 3 pieces', 'x'], /gone/, 'nor who handles another brand')
await as('leads.edit', { closed: '/leads' }); await refuses('SELECT public.lead_voice_correct(80, $1, $2)', ['queen size 3 pieces', 'x'], /Not open to you/, 'nor who has the Inbox’s box unticked')
await as(ALL, { role: 'anon' }); await refuses('SELECT public.lead_voice_correct(80, $1, $2)', ['queen size 3 pieces', 'x'], /permission denied/, 'nor the publishable key')
await owner(); await q(`SELECT set_config('test.mute', '1', false)`); await as('leads.edit'); check((await put(80, 'queen size 3 pieces', 'queen size')).words, 'queen size', 'saved also where nobody can be told')
await owner(); await q(`SELECT set_config('test.mute', '', false)`)

// ── …and the AI is told what was put right (20270110120000) ──
const told = await read('../../supabase/migrations/20270110120000_lead_voice_checked.sql')
const may = () => q(`SELECT proname, md5(prosrc), prosecdef, proacl::text FROM pg_proc WHERE proname IN ('lead_thread', 'lead_ai_context', 'lead_ai_earlier') ORDER BY 1`)
const was = await may(); await owner(); await db.exec(told); const once = await may(); await db.exec(told)
check([once.every((f, i) => f.md5 !== was[i].md5), await may()], [true, once], 'the three readers, changed once however often it runs')
check(once.map(f => [f.prosecdef, f.proacl]), was.map(f => [f.prosecdef, f.proacl]), 'and as open, or shut, as they were')
const both = { label: 'ok', words: 'queen size', heard: 'queen ⟦side⟧ ⟦tree⟧ pieces' }
await as('leads.view'); check((await one('SELECT public.lead_thread($1)', [C.one])).messages.map(m => m.voice ?? null), [both, null, { label: 'wait', words: '' }, null], 'an opened chat has what was heard beside it, where a person put it right, and nowhere else')
await as('leads.create'); check((await one('SELECT public.lead_ai_context($1)', [C.one])).messages.map(m => m.voice ?? null), [both, null, { label: 'wait', words: '' }, null], 'the AI too')
const ofOther = async () => { await as('leads.view'); return (await one('SELECT public.lead_ai_earlier($1)', [C.one]))[0].messages[0].voice }
check(await ofOther().then(v => [v.words.length, v.heard]), [500, undefined], 'of their other chats, one that nobody put right is cut as before')
await owner(); await q("UPDATE public.lead_media_words SET heard = $1, words = $2 WHERE message_id = 83", ['y'.repeat(900), `6 feet ${'y'.repeat(893)}`])
check(await ofOther().then(v => [v.words.length, v.heard.length]), [900, 900], 'one that was put right comes whole, for where two cut texts end nobody can say what is different')
await owner(); await q("UPDATE public.lead_media_words SET heard = NULL WHERE message_id = 83")

// The live database refuses an API call's UPDATE without a WHERE (safeupdate): a change on the page was not saved. PGlite does not, so the text is read.
const changes = (await q(`SELECT proname, prosrc FROM pg_proc WHERE proname LIKE 'lead\\_voice%' OR proname = 'lead_save_voice'`)).flatMap(f => [...f.prosrc.replace(/--[^\n]*/g, '').matchAll(/\b(?:UPDATE|DELETE FROM) public\.[^;]*/g)].map(m => [f.proname, /\sWHERE\s/.test(m[0])]))
check([changes.length, changes.filter(([, named]) => !named)], [8, []], 'every change says which rows')
await owner(); await q('DELETE FROM public.lead_messages WHERE id = 80'); check((await rows()).some(r => r.id === 80), false, 'a message that goes takes its words along')

console.log(`validate-lead-voice: ${checks} checks passed`)
