// Local PostgreSQL regression for 20261208201500 (2026-12-08 — the portal down from 16:45 to 20:09): a refusal the app
// shows is never SQLSTATE 40001. PostgREST runs every request inside hasql-transaction's transaction, which runs a
// transaction that fails with 40001 (serialization_failure) again at once, with no limit — so Marketing's
// "X changed this template since you opened it" refusal, raised as 40001, never answered: each stale save held one of
// PostgREST's connections until all of them were held. The migration makes every public function that raises
// USING ERRCODE = '40001' again from its OWN definition with PT409 (HTTP 409) in its place.
// PostgREST is not here: what is checked is what the migration does to the functions, run VERBATIM (three times —
// refused, applied, applied again). No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const migrations = new URL('../../supabase/migrations/', import.meta.url)
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0])[0]
const file = async (dir, name) => (await readFile(new URL(name, dir), 'utf8')).replace(/\r\n/g, '\n')

let checks = 0
const check = (actual, expected, what) => {
  assert.deepEqual(actual, expected, what)
  checks++
}

/** What a statement raises — [SQLSTATE, message] — or null when it answers. */
async function raised(sql) {
  try {
    await db.query(sql)
    return null
  } catch (e) {
    return [e.code ?? null, e.message]
  }
}

const prosrc = sig => one('SELECT prosrc FROM pg_proc WHERE oid = $1::regprocedure', [sig])
const md5 = sig => one('SELECT md5(prosrc) FROM pg_proc WHERE oid = $1::regprocedure', [sig])
const stillRaising = () => one(`SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                                WHERE n.nspname = 'public' AND p.prosrc LIKE '%''40001''%'`)

const STALE = 'MEI changed this template since you opened it — reload to see it.'
const KPI = 'A KPI item changed since the page was opened. Reload and try again.'
const SAVE = 'public.draft_save(integer,integer)'
const ITEMS = 'public.items_save(integer)'
const PLAIN = 'public.plain_refusal()'
const OTHER = 'other.keeps_it()'

try {
  const MIGRATION = await file(migrations, '20261208201500_conflicts_raise_pt409_not_40001.sql')

  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE TABLE drafts (id int PRIMARY KEY, rev int NOT NULL, updated_by text NOT NULL);
    INSERT INTO drafts VALUES (1, 2, 'MEI');

    -- As mkt_workflow_save: a save on a count somebody has moved since is refused in their words.
    CREATE FUNCTION public.draft_save(p_id int, p_rev int) RETURNS int
    LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
    DECLARE v drafts;
    BEGIN
      SELECT * INTO v FROM drafts WHERE id = p_id FOR UPDATE;
      IF p_rev IS DISTINCT FROM v.rev THEN
        RAISE EXCEPTION '% changed this template since you opened it — reload to see it.', v.updated_by USING ERRCODE = '40001';
      END IF;
      UPDATE drafts SET rev = rev + 1 WHERE id = p_id;
      RETURN v.rev + 1;
    END $$;
    REVOKE ALL ON FUNCTION public.draft_save(int, int) FROM PUBLIC;
    GRANT EXECUTE ON FUNCTION public.draft_save(int, int) TO authenticated;
    COMMENT ON FUNCTION public.draft_save(int, int) IS 'A draft saved on the count it was opened at.';

    -- As catalogue_save_kpi_items: the refusal twice in one body.
    CREATE FUNCTION public.items_save(p_which int) RETURNS void LANGUAGE plpgsql AS $$
    BEGIN
      IF p_which = 1 THEN
        RAISE EXCEPTION 'A KPI item changed since the page was opened. Reload and try again.' USING ERRCODE = '40001';
      END IF;
      IF p_which = 2 THEN
        RAISE EXCEPTION 'A KPI item changed since the page was opened. Reload and try again.' USING ERRCODE = '40001';
      END IF;
    END $$;

    -- No 40001: never made again.
    CREATE FUNCTION public.plain_refusal() RETURNS void LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'That template is not there any more.' USING ERRCODE = 'P0002'; END $$;

    -- Not the app's schema: left as it is.
    CREATE SCHEMA other;
    CREATE FUNCTION other.keeps_it() RETURNS void LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'not ours' USING ERRCODE = '40001'; END $$;
  `)

  // ── Before: the refusal is a serialization failure — what PostgREST runs again for ever ─────────────────────────────
  check(await raised('SELECT public.draft_save(1, 1)'), ['40001', STALE], 'before: a stale save is raised as 40001')
  const before = {
    save: await prosrc(SAVE),
    items: await prosrc(ITEMS),
    plain: await md5(PLAIN),
    other: await md5(OTHER),
    owner: await one('SELECT proowner::int FROM pg_proc WHERE oid = $1::regprocedure', [SAVE]),
  }

  // ── 40001 in another form stops it, and nothing changes ─────────────────────────────────────────────────────────────
  await db.exec(`
    CREATE FUNCTION public.catches_it() RETURNS text LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM 1;
      RETURN 'ok';
    EXCEPTION WHEN SQLSTATE '40001' THEN RETURN 'again';
    END $$;
  `)
  const stopped = await raised(MIGRATION)
  check(stopped && /catches_it\(\): 40001 appears in a form other than/.test(stopped[1]), true,
    '40001 in a form the swap does not know stops the migration, naming the function')
  check(await prosrc(SAVE), before.save, 'and nothing changed — the function before it in the loop is as it was')
  check(await raised('SELECT public.draft_save(1, 1)'), ['40001', STALE], 'still raised as 40001')
  await db.exec('DROP FUNCTION public.catches_it()')

  // ── Applied ──────────────────────────────────────────────────────────────────────────────────────────────────────────
  await db.exec(MIGRATION)
  check(await raised('SELECT public.draft_save(1, 1)'), ['PT409', STALE], 'a stale save is PT409, in the same words')
  check(await one('SELECT public.draft_save(1, 2)'), 3, 'a save on the right count still saves')
  check(await raised('SELECT public.draft_save(1, 2)'), ['PT409', STALE], 'and the count it moved is stale at once')
  check(await raised('SELECT public.items_save(1)'), ['PT409', KPI], 'the first of two refusals in one body')
  check(await raised('SELECT public.items_save(2)'), ['PT409', KPI], 'the second of two refusals in one body')
  check(await stillRaising(), 0, 'no public function raises 40001')

  check(await prosrc(SAVE), before.save.replace("USING ERRCODE = '40001'", "USING ERRCODE = 'PT409'"),
    'the body is its own, the one clause swapped')
  check(await prosrc(ITEMS), before.items.replaceAll("USING ERRCODE = '40001'", "USING ERRCODE = 'PT409'"),
    'both clauses swapped, nothing else')
  check(await md5(PLAIN), before.plain, 'a function without 40001 is not made again')
  check(await raised('SELECT public.plain_refusal()'), ['P0002', 'That template is not there any more.'], 'and refuses as it did')
  check(await md5(OTHER), before.other, 'a function outside public is left alone')

  const kept = await q(`SELECT prosecdef, proconfig, proowner::int AS owner, obj_description(oid, 'pg_proc') AS comment,
                               has_function_privilege('authenticated', oid, 'EXECUTE') AS authenticated,
                               has_function_privilege('anon', oid, 'EXECUTE') AS anon
                        FROM pg_proc WHERE oid = $1::regprocedure`, [SAVE])
  check(kept[0], {
    prosecdef: true, proconfig: ['search_path=public'], owner: before.owner,
    comment: 'A draft saved on the count it was opened at.', authenticated: true, anon: false,
  }, 'SECURITY DEFINER, search_path, owner, comment and grants are kept')

  // ── Applied again: nothing to do ─────────────────────────────────────────────────────────────────────────────────────
  const after = { save: await md5(SAVE), items: await md5(ITEMS) }
  await db.exec(MIGRATION)
  check({ save: await md5(SAVE), items: await md5(ITEMS) }, after, 'run again, it changes nothing')
  check(await raised('SELECT public.draft_save(1, 1)'), ['PT409', STALE], 'and the refusal is still PT409')

  console.log(`conflicts raise PT409, not 40001: ${checks} checks passed`)
} finally {
  await db.close()
}
