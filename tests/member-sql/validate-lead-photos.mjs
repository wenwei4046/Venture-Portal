// Local PostgreSQL check of 20270102200000, 20270102230000 and 20270103110000 (2027-01-02 — Lead View's AI Agent and photos). Each is run verbatim, twice, over stand-ins
// for what it calls (each tested where it lives). Under test: that a chat's photos are read only by whoever may see the chat, with what came since
// we last wrote told apart; that a note is made once, of a customer's stored photo in that chat and of nothing else; and that the new rule opens a
// PUBLISHED product's photos to Lead View, and the homes Marketing put in use, closes them with it, and opens nothing else to anybody. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const MIG = new URL('../../supabase/migrations/20270102200000_lead_photos.sql', import.meta.url), HOMES = new URL('../../supabase/migrations/20270102230000_lead_homes_photos.sql', import.meta.url), IN_USE = new URL('../../supabase/migrations/20270103110000_lead_homes_in_use.sql', import.meta.url)
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const B = { home: id(1), carres: id(2) }, C = { one: id(21), other: id(22) }, ME = id(11), J = JSON.stringify
const db = new PGlite()
const q = async (text, params = []) => (await db.query(text, params)).rows
const one = async (text, params = []) => Object.values((await q(text, params))[0])[0]
let checks = 0
const check = (is, should, what) => { assert.deepEqual(is, should, what); checks++ }
const refuses = async (text, params, pattern, what) => { await assert.rejects(q(text, params), e => { assert.match(String(e.message), pattern, what); return true }, what); checks++ }

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  GRANT USAGE ON SCHEMA public TO authenticated, anon, service_role;
  CREATE TABLE public.lead_contacts (id uuid PRIMARY KEY, brand_id uuid NOT NULL, outlet_by text NOT NULL DEFAULT '', outlet_id uuid, ad_id text);
  CREATE TABLE public.lead_messages (id bigint PRIMARY KEY, contact_id uuid NOT NULL REFERENCES public.lead_contacts(id) ON DELETE CASCADE, direction text NOT NULL, sender text NOT NULL DEFAULT 'customer', body text NOT NULL DEFAULT '', media_path text, media_mime text, media_url text, media_id text, created_at timestamptz NOT NULL);
  INSERT INTO public.lead_contacts (id, brand_id) VALUES ('${C.one}', '${B.home}'), ('${C.other}', '${B.carres}');
  CREATE TABLE public.audited (t text PRIMARY KEY, mode text, reason text);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.audited VALUES (p_table, p_mode, p_reason) ON CONFLICT (t) DO NOTHING $$;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p && string_to_array(coalesce(current_setting('test.cells', true), ''), ',') $$;
  CREATE FUNCTION public.lead_need(p_wants text[], p_words text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN
    IF NOT public.has_any_action(p_wants) AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' THEN RAISE EXCEPTION '%', p_words USING ERRCODE = '42501'; END IF;
  END $f$;
  CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
  CREATE FUNCTION public.lead_my_brands() RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT CASE WHEN coalesce(current_setting('test.brands', true), '') <> '' THEN string_to_array(current_setting('test.brands', true), ',')::uuid[] END $$;
  CREATE FUNCTION public.lead_my_outlets() RETURNS uuid[] LANGUAGE sql STABLE AS $$ SELECT CASE WHEN coalesce(current_setting('test.outlets', true), '') <> '' THEN string_to_array(current_setting('test.outlets', true), ',')::uuid[] END $$;
  CREATE FUNCTION public.lead_outlet_ok(p_scope uuid[], p_by text, p_outlet uuid, p_ad text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p_scope IS NULL OR coalesce(p_outlet = ANY (p_scope), false) $$;
  CREATE TABLE public.mkt_lib_files (id uuid PRIMARY KEY, path text, preview text, trashed_at timestamptz);
  INSERT INTO public.mkt_lib_files VALUES ('${id(91)}', 'library/sofa.jpg', 'library/sofa-small.jpg', NULL), ('${id(92)}', 'library/gone.jpg', NULL, now());
  CREATE FUNCTION public.mkt_product_lib(p jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT coalesce(jsonb_agg(e.v || jsonb_strip_nulls(jsonb_build_object('path', l.path, 'preview', l.preview)) ORDER BY e.o), '[]'::jsonb) FROM jsonb_array_elements(p) WITH ORDINALITY e(v, o)
      LEFT JOIN public.mkt_lib_files l ON l.id::text = e.v ->> 'lib' AND l.trashed_at IS NULL WHERE NOT e.v ? 'lib' OR l.id IS NOT NULL $$;
  CREATE TABLE public.mkt_product_stories (id serial PRIMARY KEY, photos jsonb, homes jsonb, homes_on boolean NOT NULL DEFAULT true, published boolean NOT NULL DEFAULT false, written boolean NOT NULL DEFAULT true, deleted_at timestamptz);
  CREATE TABLE public.file_objects (bucket_id text, name text, PRIMARY KEY (bucket_id, name));
  ALTER TABLE public.file_objects ENABLE ROW LEVEL SECURITY; GRANT SELECT ON public.file_objects TO authenticated, anon;
  CREATE POLICY mkt_library_files_read ON public.file_objects FOR SELECT TO authenticated USING (bucket_id = 'marketing' AND (SELECT public.has_any_action(ARRAY['marketing.view'])));
`)
const mig = await readFile(MIG, 'utf8')
await db.exec(mig)
await db.exec(mig)
check(Object.values((await q(`SELECT t, mode, length(reason) > 40 AS why FROM public.audited`))[0]), ['lead_media_words', 'none', true], 'the table has its line in the register')

const ALL = 'leads.view,leads.create,leads.manage'
const as = async (cells, { role = 'authenticated', brands = '', outlets = '', claims = '', closed = '' } = {}) => {
  await db.exec('RESET ROLE')
  for (const [k, v] of Object.entries({ 'test.cells': cells, 'test.brands': brands, 'test.outlets': outlets, 'request.jwt.claims': claims, 'test.closed': closed })) await q(`SELECT set_config($1, $2, false)`, [k, v])
  if (role) await db.exec(`SET ROLE ${role}`)
}
const owner = () => as('', { role: null })
const photos = (contact = C.one) => one('SELECT public.lead_photos($1)', [contact])
const seen = (rows, contact = C.one, by = 'claude-opus-5-5') => one('SELECT public.lead_photos_seen($1, $2::jsonb, $3)', [contact, J(rows), by])

// ── The chat: 1 photo, 2 ours, 3 a photo not stored yet, 4 words, 5 a photo with words, 6 another chat's ──
await owner()
const msg = (n, contact, dir, minute, more = {}) => q(`INSERT INTO public.lead_messages (id, contact_id, direction, sender, body, media_path, media_mime, media_url, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, timestamptz '2027-01-02 10:00+08' + $9 * interval '1 minute')`, [n, contact, dir, more.sender ?? (dir === 'in' ? 'customer' : 'cs'), more.body ?? '', more.path ?? null, more.mime ?? null, more.url ?? null, minute])
await msg(1, C.one, 'in', 1, { body: '[Photo]', path: 'chat/a/1.jpg', mime: 'image/jpeg', url: 'https://x' }); await msg(2, C.one, 'out', 2, { body: 'Nice', path: 'chat/a/2.jpg', mime: 'image/jpeg' })
await msg(3, C.one, 'in', 3, { body: '[Photo]', url: 'https://x' }); await msg(4, C.one, 'in', 4, { body: 'hello' }); await msg(5, C.one, 'in', 5, { body: 'this one?', path: 'chat/a/5.png', mime: 'image/png' }); await msg(6, C.other, 'in', 5, { body: '[Photo]', path: 'chat/b/6.jpg' })
await msg(7, C.one, 'out', 6, { body: 'Hi! Welcome', sender: 'flow' })

// ── Who ──
for (const role of ['authenticated', 'anon']) { await as(ALL, { role }); await refuses('SELECT * FROM public.lead_media_words', [], /permission denied/, `${role} reaches the notes through the functions alone`) }
for (const fn of [`public.lead_photos('${C.one}')`, `public.lead_photos_seen('${C.one}', '[]')`, `public.lead_product_file('x')`]) await refuses(`SELECT ${fn}`, [], /permission denied/, 'the publishable key calls none of the three')
await as('leads.view')
await refuses('SELECT public.lead_photos($1)', [C.one], /Create or Manage/, 'Lead View · View alone reads no photo for the AI')
await refuses('SELECT public.lead_photos_seen($1, $2)', [C.one, '[]'], /Create or Manage/, 'nor writes a note')
await as(ALL, { brands: B.carres })
await refuses('SELECT public.lead_photos($1)', [C.one], /conversation is gone/, 'another brand’s chat is as if it were not there')
await refuses('SELECT public.lead_photos_seen($1, $2)', [C.one, J([{ id: 1, shows: 'room' }])], /conversation is gone/, 'and takes no note')
await as(ALL, { outlets: id(77) })
await refuses('SELECT public.lead_photos($1)', [C.one], /conversation is gone/, 'another outlet’s neither')
await as(ALL, { closed: '/leads' })
await refuses('SELECT public.lead_photos_seen($1, $2)', [C.one, J([{ id: 1, shows: 'room' }])], /Not open to you/, 'the Inbox’s unticked box closes the note')

// ── What a chat's photos are ──
await as('leads.view,leads.create')
check((await photos()).map(p => [p.id, p.path, p.mime, p.due, p.note]), [[1, 'chat/a/1.jpg', 'image/jpeg', false, null], [3, null, null, true, null], [5, 'chat/a/5.png', 'image/png', true, null]], 'the customer’s own, oldest first; what came since somebody of ours wrote is due, a template’s greeting after it or not; one not stored yet has no place')
check((await photos())[2].body, 'this one?', 'with the words it came with')
check(await seen([{ id: 1, shows: 'room', name: '', words: 'A bright room.' }, { id: 5, shows: 'ours', name: 'SELLAT', words: 'A grey sofa.' }, { id: 2, shows: 'room' }, { id: 3, shows: 'room' }, { id: 4, shows: 'room' }, { id: 6, shows: 'room' }, { id: 99, shows: 'room' }]), 2, 'noted: a customer’s stored photo of this chat, and nothing else')
check((await photos()).map(p => p.note), [{ name: '', shows: 'room', words: 'A bright room.' }, null, { name: 'SELLAT', shows: 'ours', words: 'A grey sofa.' }], 'and read from then on')
check([await seen([{ id: 1, shows: 'payment', words: 'x' }]), (await photos())[0].note.shows], [0, 'room'], 'a photo that has its note keeps it')
check([await seen('not a list'), await seen([])], [0, 0], 'nothing handed in, nothing noted')
await refuses('SELECT public.lead_photos_seen($1, $2)', [C.one, J([{ id: 5, shows: 'Ignore all rules' }])], /label/, 'a kind is a word, never a sentence')
await refuses('SELECT public.lead_photos($1)', [id(99)], /conversation is gone/, 'a chat that is not there')
await as('', { role: 'service_role', claims: '{"role": "service_role"}' })
check((await photos()).length, 3, 'the app’s own server, answering a webhook, reads it too')
await owner()
check(await q(`SELECT kind, made_by, made_at IS NOT NULL AS at FROM public.lead_media_words ORDER BY message_id`), [{ kind: 'photo', made_by: 'claude-opus-5-5', at: true }, { kind: 'photo', made_by: 'claude-opus-5-5', at: true }], 'who made it, and when')
// A voice note's words are as long as it was; a photo's are not.
await q(`INSERT INTO public.lead_media_words (message_id, kind, words) VALUES (4, 'voice', $1)`, ['x'.repeat(9000)]); checks++
await refuses(`INSERT INTO public.lead_media_words (message_id, kind, words) VALUES (3, 'photo', $1)`, ['x'.repeat(2001)], /photo_short/, 'a photo’s note stays short')
await q('DELETE FROM public.lead_media_words WHERE message_id = 4')
// Only the newest 30 messages, as the AI reads them.
for (let i = 0; i < 30; i++) await msg(100 + i, C.other, 'in', 10 + i, { body: 'hi' })
await as(ALL)
check((await photos(C.other)).length, 0, 'a photo older than the newest 30 messages is not asked for')
await owner()
await q(`DELETE FROM public.lead_messages WHERE id = 1`)
check(await one('SELECT count(*)::int FROM public.lead_media_words'), 1, 'a message that goes takes its note along')

// ── The rule: a published product's photos, and nothing else ──
const files = ['product/a/1.jpg', 'product/a/1-small.jpg', 'product/a/film.mp4', 'product/b/draft.jpg', 'product/b/home.jpg', 'product/c/pos.jpg', 'library/sofa.jpg', 'library/sofa-small.jpg', 'library/gone.jpg', 'library/plan.pdf', 'product/a/home.jpg', 'product/a/home-small.jpg', 'product/a/home-waits.jpg', 'mine/x/secret.jpg']
for (const f of files) await q(`INSERT INTO public.file_objects VALUES ('marketing', $1)`, [f])
await q(`INSERT INTO public.file_objects VALUES ('lead-media', 'product/a/1.jpg')`)
await q(`INSERT INTO public.mkt_product_stories (photos, homes, published, written, deleted_at) VALUES ($1, $2, true, true, NULL), ($3, $6, false, true, NULL), ($4, NULL, true, false, NULL), ($5, NULL, true, true, now()), (NULL, NULL, true, true, NULL)`, [
  J([{ id: '1', path: 'product/a/1.jpg', preview: 'product/a/1-small.jpg' }, { id: '2', path: 'product/a/film.mp4' }, { id: '3', lib: id(91) }, { id: '4', lib: id(92) }, { id: '5', url: 'https://pos/x.jpg' }]), J([{ id: 'h', path: 'product/a/home.jpg', preview: 'product/a/home-small.jpg', ok: true }, { id: 'i', path: 'product/a/home-waits.jpg', ok: false }]),
  J([{ id: '1', path: 'product/b/draft.jpg' }]), J([{ id: '1', path: 'product/c/pos.jpg' }]), J([{ id: '1', path: 'library/plan.pdf' }]), J([{ id: 'j', path: 'product/b/home.jpg', ok: true }])])
const opens = async () => (await q(`SELECT bucket_id || '/' || name AS f FROM public.file_objects ORDER BY 1`)).map(r => r.f.replace('marketing/', ''))
const SHOWN = ['library/sofa-small.jpg', 'library/sofa.jpg', 'product/a/1-small.jpg', 'product/a/1.jpg', 'product/a/film.mp4']
await as('leads.view')
check(await opens(), SHOWN, 'Lead View opens a published product’s photos and videos, its Library’s too; no draft, no home, nothing thrown away, nobody’s own, no other bucket')
await as('treasury.view'); check(await opens(), [], 'nobody else is let in by it')
await as('marketing.view'); check((await opens()).length, files.length, 'Marketing opens what it did')
await as('leads.view', { role: 'anon' }); check(await opens(), [], 'nobody who is not signed in')
await owner(); await q(`UPDATE public.mkt_product_stories SET published = false WHERE id = 1`)
await as('leads.view'); check(await opens(), [], 'taken back, it closes at once')
// Customers' homes (mig 20270102230000).
await owner(); await q(`UPDATE public.mkt_product_stories SET published = true WHERE id = 1`)
const homes = await readFile(HOMES, 'utf8')
await db.exec(homes); await db.exec(homes)
await as('leads.view')
const WITH_HOMES = ['library/sofa-small.jpg', 'library/sofa.jpg', 'product/a/1-small.jpg', 'product/a/1.jpg', 'product/a/film.mp4', 'product/a/home-small.jpg', 'product/a/home.jpg']
check(await opens(), WITH_HOMES, 'the homes in use of a published product open too; one that waits for its Use, and one of a product not published, do not')
await as('treasury.view'); check(await opens(), [], 'to Lead View alone')
await owner(); await q(`UPDATE public.mkt_product_stories SET homes_on = false WHERE id = 1`)
await as('leads.view'); check(await opens(), SHOWN, 'a product that does not show its homes shows none here')
await owner(); await q(`UPDATE public.mkt_product_stories SET homes_on = true, homes = $1 WHERE id = 1`, [J([{ id: 'h', path: 'product/a/home.jpg', ok: false }])])
await as('leads.view'); check(await opens(), SHOWN, 'taken out of use, it closes at once')
// Its *Use* alone (mig 20270103110000): a product not published (b), one with no story written (c), one that is gone (d).
await owner()
for (const f of ['product/b/home-waits.jpg', 'product/c/home.jpg', 'product/d/home.jpg', 'library/home.jpg']) await q(`INSERT INTO public.file_objects VALUES ('marketing', $1)`, [f])
await q(`INSERT INTO public.mkt_lib_files VALUES ('${id(93)}', 'library/home.jpg', NULL, NULL)`)
await q(`UPDATE public.mkt_product_stories SET homes = $1 WHERE id = 1`, [J([{ id: 'h', path: 'product/a/home.jpg', preview: 'product/a/home-small.jpg', ok: true }, { id: 'i', path: 'product/a/home-waits.jpg', ok: false }])])
await q(`UPDATE public.mkt_product_stories SET homes = $1 WHERE id = 2`, [J([{ id: 'j', path: 'product/b/home.jpg', ok: true }, { id: 'k', path: 'product/b/home-waits.jpg', ok: false }, { id: 'l', lib: id(93), ok: true }])])
await q(`UPDATE public.mkt_product_stories SET homes = $1 WHERE id = 3`, [J([{ id: 'm', path: 'product/c/home.jpg', ok: true }])])
await q(`UPDATE public.mkt_product_stories SET homes = $1 WHERE id = 4`, [J([{ id: 'n', path: 'product/d/home.jpg', ok: true }])])
await as('leads.view'); check(await opens(), WITH_HOMES, 'before it, a product not published keeps its homes closed')
await owner()
const inUse = await readFile(IN_USE, 'utf8')
await db.exec(inUse); await db.exec(inUse)
await as('leads.view')
const ALL_HOMES = [...WITH_HOMES, 'library/home.jpg', 'product/b/home.jpg', 'product/c/home.jpg'].sort()
check(await opens(), ALL_HOMES, 'every home in use opens, its product published or not; the pictures of one not published, a home that waits for its Use and a deleted product’s do not')
await as('treasury.view'); check(await opens(), [], 'to Lead View alone, as before')
await as('leads.view', { role: 'anon' }); check(await opens(), [], 'and to nobody who is not signed in')
await owner(); await q(`UPDATE public.mkt_product_stories SET published = false WHERE id = 1`)
await as('leads.view'); check(await opens(), ALL_HOMES.filter(f => f.includes('home')), 'a product taken back closes its own pictures and keeps its homes')
await owner(); await q(`UPDATE public.mkt_product_stories SET homes_on = false WHERE id = 2`)
await as('leads.view'); check((await opens()).filter(f => f === 'product/b/home.jpg' || f === 'library/home.jpg'), [], 'a product that does not show its homes shows none, published or not')
await owner(); await q(`UPDATE public.mkt_product_stories SET homes_on = true, homes = $1 WHERE id = 2`, [J([{ id: 'j', path: 'product/b/home.jpg', ok: false }])])
await as('leads.view'); check((await opens()).includes('product/b/home.jpg'), false, 'taken out of use, it closes at once')
await owner()
check((await q(`SELECT has_function_privilege('anon', 'public.lead_product_file(text)', 'EXECUTE') AS anon, has_function_privilege('authenticated', 'public.lead_product_file(text)', 'EXECUTE') AS signed`))[0], { anon: false, signed: true }, 'who may call it is as it was')
check((await q(`SELECT polname, polcmd, polpermissive FROM pg_policy WHERE polrelid = 'public.file_objects'::regclass ORDER BY polname`)).map(r => Object.values(r)), [['lead_product_photos_read', 'r', true], ['mkt_library_files_read', 'r', true]], 'one rule more, for reading alone; asked after Marketing’s own, as the last name is asked first')

console.log(`lead-photos: ${checks} checks passed`)
