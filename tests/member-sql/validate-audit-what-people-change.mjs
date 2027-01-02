// Local PostgreSQL regression for 20270103090000 — of Lead View's customers and the report's branches the Audit Log keeps what a
// person changed (2027-01-02, PR 9 of the database's lightening). The migration runs VERBATIM, twice, over production's own trigger
// function, `audit_attach`, `audit_register` and reader (cut from the migration that made them, their md5 production's), the two
// tables registered as production has them, and a third nobody means to touch. Under test: a machine's write leaves no line, a
// person's leaves the whole of one, straight or through a function; what columns are kept is as it was; the old lines stay, and
// whoever could read them still does. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const q = async (sql, params = []) => (await db.query(sql, params)).rows
const one = async (sql, params = []) => Object.values((await q(sql, params))[0] ?? { v: null })[0]
let checks = 0
const check = (actual, expected, what) => { assert.deepEqual(actual, expected, what); checks++ }
const id = v => `00000000-0000-4000-8000-${String(v).padStart(12, '0')}`
const migration = async name => (await readFile(new URL(`../../supabase/migrations/${name}.sql`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n')

const CS = id(1) // Customer Service, signed in
const OTHER = id(2) // signed in, without Lead View

try {
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true), '') $$;
    GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
    CREATE TABLE users(id uuid PRIMARY KEY, name text, email text);
    INSERT INTO users VALUES ('${CS}', 'CS', 'cs@example.com'), ('${OTHER}', 'OTHER', 'other@example.com');
    CREATE FUNCTION current_permissions() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT CASE WHEN auth.uid() = '${CS}' THEN ARRAY['leads'] ELSE ARRAY['treasury'] END $$;
    CREATE FUNCTION current_sensitive_fields() RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT '{}'::text[] $$;
    -- The columns this is about; production's have some forty more.
    CREATE TABLE lead_contacts(id uuid PRIMARY KEY, name text, stage text, phone text, customer_read_at timestamptz, last_at timestamptz, last_dir text, last_text text, page_unread integer, updated_at timestamptz);
    CREATE TABLE report_branches(id uuid PRIMARY KEY, name text, type text, sheet_url text, sheet_synced_at timestamptz, sheet_sync_error text);
    CREATE TABLE lead_flows(id uuid PRIMARY KEY, name text);
    CREATE TABLE audit_events(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, occurred_at timestamptz NOT NULL DEFAULT now(), actor_id uuid, table_name text NOT NULL,
      row_key text, op text NOT NULL, old_row jsonb, new_row jsonb, changed text[], txid bigint NOT NULL DEFAULT txid_current(), actor_source text, needs text[]);
    CREATE TABLE audit_tables(table_name text PRIMARY KEY, label text NOT NULL, area text NOT NULL, mode text NOT NULL, read_keys text[] NOT NULL DEFAULT '{}',
      key_columns text[] NOT NULL DEFAULT '{}', label_columns text[] NOT NULL DEFAULT '{}', ignore_columns text[] NOT NULL DEFAULT '{}', omit_columns text[] NOT NULL DEFAULT '{}',
      diff_only boolean NOT NULL DEFAULT false, salary_columns text[] NOT NULL DEFAULT '{}', nric_columns text[] NOT NULL DEFAULT '{}', bank_columns text[] NOT NULL DEFAULT '{}',
      needs_rule text, actor_column text, reason text);
    GRANT SELECT, INSERT, UPDATE, DELETE ON lead_contacts, report_branches, lead_flows TO authenticated, service_role;
  `)

  // Production's own, cut from the migration that made them.
  const made = await migration('20261008190000_app_wide_audit')
  const BODIES = { audit_row_change: '6a2539f2d81e329d21183943cfe2e84e', audit_attach: '63aa05351f654ca4634ab13e0745dfb7', audit_register: 'f950a59e42bd2f41744db75cf3729f02', audit_changes: '8ae6b245698a00206fd7ddb21b7ddd09' }
  for (const [name, md5] of Object.entries(BODIES)) {
    const match = new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\bAS\\s+(\\$\\w*\\$)`).exec(made)
    await db.exec(made.slice(match.index, made.indexOf(`${match[1]};`, match.index + match[0].length) + match[1].length + 1))
    check(await one('SELECT md5(prosrc) FROM pg_proc WHERE proname = $1', [name]), md5, `${name} is production's body (2027-01-02)`)
  }
  await db.exec(`GRANT EXECUTE ON FUNCTION audit_changes(text[], uuid, boolean, timestamptz, timestamptz, text, bigint, integer) TO authenticated;
    SELECT audit_register('lead_contacts', 'Lead View customers', 'Member services', '{leads}', 'all', p_labels => '{name}', p_omit => '{last_at,last_dir,last_text}', p_ignore => '{page_unread}');
    SELECT audit_register('report_branches', 'Report branches', 'Member services', '{revenue}', p_labels => '{name,type}', p_ignore => '{sheet_synced_at}');
    SELECT audit_register('lead_flows', 'Reply templates', 'Member services', '{leads}');
    -- A person's press as the app sends it: a function that runs as its owner.
    CREATE FUNCTION lead_set_stage(p_id uuid, p_stage text) RETURNS void LANGUAGE sql SECURITY DEFINER AS $$ UPDATE lead_contacts SET stage = p_stage WHERE id = p_id $$;`)

  const as = async (sub, role, sql, params = []) => {
    await q(`SELECT set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false)`, [sub ?? '', role ?? ''])
    await db.exec(`SET ROLE ${role ?? 'postgres'}`)
    try { return await q(sql, params) } finally {
      await db.exec('RESET ROLE')
      await q(`SELECT set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', '', false)`)
    }
  }
  const server = (sql, params) => as(null, 'service_role', sql, params)
  const person = (sql, params) => as(CS, 'authenticated', sql, params)
  const database = sql => as(null, null, sql)
  const lines = () => q('SELECT table_name, op, actor_id, actor_source, row_key, changed, old_row, new_row FROM audit_events ORDER BY id')
  const kept = async () => (await lines()).map(l => [l.table_name, l.op, l.actor_id ? 'person' : l.actor_source])
  const since = async n => (await lines()).slice(n)

  // ── As it was: a machine's writes, each a line ──
  await server(`INSERT INTO lead_contacts(id, name, stage) VALUES ($1, 'AMY', 'new')`, [id(11)])
  await server(`UPDATE lead_contacts SET customer_read_at = now() WHERE id = $1`, [id(11)])
  await database(`INSERT INTO report_branches(id, name, type) VALUES ('${id(21)}', 'KL', 'sheet')`)
  await person(`UPDATE lead_contacts SET stage = 'quoted' WHERE id = $1`, [id(11)])
  const before = await lines()
  check(await kept(), [['lead_contacts', 'INSERT', 'server'], ['lead_contacts', 'UPDATE', 'server'], ['report_branches', 'INSERT', 'database'], ['lead_contacts', 'UPDATE', 'person']],
    'before: every write, whoever made it')
  const registered = () => q(`SELECT to_jsonb(t) - 'mode' AS line FROM audit_tables t ORDER BY table_name`)
  const register = await registered()

  const sql = await migration('20270103090000_audit_what_people_change')
  await db.exec(sql)
  await db.exec(sql)
  checks++

  // ── What the register says ──
  check(await q('SELECT table_name, mode FROM audit_tables ORDER BY table_name'),
    [{ table_name: 'lead_contacts', mode: 'people' }, { table_name: 'lead_flows', mode: 'all' }, { table_name: 'report_branches', mode: 'people' }], 'the two, and no other')
  check(await registered(), register, 'who may read them, and which columns are kept: as it was')
  check(await q(`SELECT c.relname AS t, pg_get_triggerdef(g.oid) ~ 'WHEN \\(\\(auth\\.uid\\(\\) IS NOT NULL\\)\\)' AS people, g.tgenabled AS on FROM pg_trigger g JOIN pg_class c ON c.oid = g.tgrelid WHERE g.tgname LIKE 'audit\\_%' ORDER BY 1`),
    [{ t: 'lead_contacts', people: true, on: 'O' }, { t: 'lead_flows', people: false, on: 'O' }, { t: 'report_branches', people: true, on: 'O' }],
    'one trigger each, on, fired for a signed-in person alone')
  check(await lines(), before, 'the lines already there stay, word for word')

  // ── A machine's write leaves none ──
  let n = before.length
  await server(`INSERT INTO lead_contacts(id, name, stage) VALUES ($1, 'BEN', 'new')`, [id(12)])
  await server(`UPDATE lead_contacts SET phone = '0123456789', customer_read_at = now() WHERE id = $1`, [id(12)])
  await server(`UPDATE lead_contacts SET name = 'BEN TAN' WHERE id = $1`, [id(12)])
  await database(`UPDATE report_branches SET sheet_sync_error = 'The sheet is not shared' WHERE id = '${id(21)}'`)
  await database(`DELETE FROM lead_contacts WHERE id = '${id(12)}'`)
  check(await since(n), [], 'the webhooks, the 5-minute check, the sheets, a migration: no line')

  // ── A person's is whole ──
  await person(`UPDATE lead_contacts SET stage = 'won', last_text = 'ok' WHERE id = $1`, [id(11)])
  let [line] = await since(n)
  check([line.actor_id, line.actor_source, line.op, line.row_key, line.changed], [CS, 'portal', 'UPDATE', id(11), ['last_text', 'stage']], 'who, where from, whose row, what changed')
  check([line.old_row.stage, line.new_row.stage, line.new_row.name, 'last_text' in line.new_row], ['quoted', 'won', 'AMY', false], 'before and after, the customer named, the message itself never copied')
  n++
  await person('SELECT lead_set_stage($1, $2)', [id(11), 'lost'])
  ;[line] = await since(n)
  check([line.actor_id, line.changed, line.new_row.stage], [CS, ['stage'], 'lost'], "through one of Lead View's functions, which run as their owner: the person's all the same")
  n++
  await person(`UPDATE lead_contacts SET page_unread = 3 WHERE id = $1`, [id(11)])
  check(await since(n), [], 'a column never recorded is not recorded now')
  await person(`INSERT INTO lead_contacts(id, name) VALUES ($1, 'TYPED IN')`, [id(13)])
  await person(`DELETE FROM lead_contacts WHERE id = $1`, [id(13)])
  await person(`UPDATE report_branches SET sheet_url = 'https://example.com' WHERE id = $1`, [id(21)])
  check((await kept()).slice(n), [['lead_contacts', 'INSERT', 'person'], ['lead_contacts', 'DELETE', 'person'], ['report_branches', 'UPDATE', 'person']], "a customer typed in, one taken out, a branch's sheet")
  n += 3

  // ── Any other table: as before ──
  await server(`INSERT INTO lead_flows VALUES ($1, 'Welcome')`, [id(31)])
  check((await kept()).slice(n), [['lead_flows', 'INSERT', 'server']], "another table's machine writes are kept as before")

  // ── Reading: whoever could still does, and nobody more ──
  const read = async who => (await as(who, 'authenticated', `SELECT table_name, op, actor_id FROM audit_changes(NULL, NULL, false, NULL, NULL, NULL, NULL, 100) ORDER BY id`)).map(l => `${l.table_name} ${l.op} ${l.actor_id ? 'person' : 'machine'}`)
  check(await read(CS), ['lead_contacts INSERT machine', 'lead_contacts UPDATE machine', 'lead_contacts UPDATE person', 'lead_contacts UPDATE person', 'lead_contacts UPDATE person',
    'lead_contacts INSERT person', 'lead_contacts DELETE person', 'lead_flows INSERT machine'], "Lead View's reader: the old lines and the new, and no branch")
  check(await read(OTHER), [], 'somebody without Lead View: none, as before')

  // ── And back ──
  await db.exec(`UPDATE audit_tables SET mode = 'all' WHERE table_name IN ('lead_contacts', 'report_branches'); SELECT audit_attach('lead_contacts'), audit_attach('report_branches');`)
  n = (await lines()).length
  await server(`UPDATE lead_contacts SET customer_read_at = now() WHERE id = $1`, [id(11)])
  check((await kept()).slice(n), [['lead_contacts', 'UPDATE', 'server']], "to undo: the same with 'all'")

  console.log(`✓ the Audit Log keeps what people change of two tables: ${checks} checks`)
} finally {
  await db.close()
}
