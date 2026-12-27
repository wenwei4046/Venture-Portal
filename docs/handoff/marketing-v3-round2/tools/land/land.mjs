// The integrator's: a migration tried on production, or put on it. Run from the PR's worktree.
//   node land.mjs <migration.sql> --dry              whole, in one transaction that always ends in an exception: nothing can stay
//   LAND=yes node land.mjs <migration.sql> --apply    whole, in one transaction, its record in schema_migrations; kept only when nothing is wrong
// Says: rows that came or went by table, tables made (row security, policies, who may touch them), functions changed / new / gone, any that anon may call.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
const [src, mode, ...rest] = process.argv.slice(2)
const apply = mode === '--apply'
if (apply && process.env.LAND !== 'yes') throw new Error('LAND=yes')
const okRows = new Set((rest.find(a => a.startsWith('--rows=')) ?? '').slice(7).split(',').filter(Boolean))
const okAnon = new Set((rest.find(a => a.startsWith('--anon=')) ?? '').slice(7).split(',').filter(Boolean))
const sql = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n')
const [, version, name] = path.basename(src).match(/^(\d{14})_(.+)\.sql$/)
const from = sql.startsWith('BEGIN;\n') ? -1 : sql.indexOf('\nBEGIN;\n'), to = sql.lastIndexOf('\nCOMMIT;')
if ((from < 0 && !sql.startsWith('BEGIN;\n')) || to < 0) throw new Error('its BEGIN and COMMIT')
const body = sql.slice(from + 8, to + 1)
if (/^\s*(COMMIT|BEGIN|ROLLBACK)\s*;/m.test(body.replace(/\$[a-z_]*\$[\s\S]*?\$[a-z_]*\$/g, ''))) throw new Error('a second transaction in it')
const TABLES = `(c.relname LIKE 'mkt\\_%' OR c.relname IN ('payment_requests','payment_request_items','payment_request_files','payment_request_shares','app_notifications','permission_page_tabs','permission_tab_cells','permission_table_reads','permission_table_writes','audit_tables','file_buckets','file_objects','payment_vouchers','invoices'))`
const out = `BEGIN;
SET LOCAL lock_timeout = '${apply ? 5 : 3}s';
SET LOCAL statement_timeout = '120s';
CREATE TEMP TABLE land_rows (t text PRIMARY KEY, n bigint) ON COMMIT DROP;
DO $b$ DECLARE r record; v bigint; BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND ${TABLES} LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.relname) INTO v; INSERT INTO land_rows VALUES (r.relname, v);
  END LOOP;
END $b$;
CREATE TEMP TABLE land_fn ON COMMIT DROP AS
  SELECT p.oid::regprocedure::text AS f, md5(replace(p.prosrc, chr(13), '')) AS m, has_function_privilege('anon', p.oid, 'EXECUTE') AS a
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public';
${body}
${apply ? `INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ('${version}', '${name}');` : ''}
DO $land$
DECLARE
  r record; v bigint; w bigint; v_rows jsonb := '[]'; v_tables jsonb; v_new jsonb; v_changed jsonb; v_gone jsonb; v_anon jsonb; v_pol jsonb;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND ${TABLES} LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', r.relname) INTO v;
    SELECT n INTO w FROM land_rows WHERE t = r.relname;
    IF v IS DISTINCT FROM w AND (w IS NOT NULL OR v > 0) THEN v_rows := v_rows || jsonb_build_object('t', r.relname, 'was', w, 'now', v); END IF;
  END LOOP;
  SELECT coalesce(jsonb_agg(jsonb_build_object('t', c.relname, 'rls', c.relrowsecurity, 'policies', (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid),
           'anon', has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE'), 'authenticated', has_table_privilege('authenticated', c.oid, 'SELECT, INSERT, UPDATE, DELETE'),
           'audited', EXISTS (SELECT 1 FROM public.audit_tables a WHERE to_jsonb(a)::text LIKE '%"' || c.relname || '"%'))), '[]') INTO v_tables
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND ${TABLES} AND NOT EXISTS (SELECT 1 FROM land_rows l WHERE l.t = c.relname);
  SELECT coalesce(jsonb_agg(p.oid::regprocedure::text ORDER BY 1) FILTER (WHERE l.f IS NULL), '[]'),
         coalesce(jsonb_agg(p.oid::regprocedure::text ORDER BY 1) FILTER (WHERE l.f IS NOT NULL AND l.m <> md5(replace(p.prosrc, chr(13), ''))), '[]'),
         coalesce(jsonb_agg(p.oid::regprocedure::text ORDER BY 1) FILTER (WHERE has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT coalesce(l.a, false) AND p.prorettype <> 'trigger'::regtype), '[]')
    INTO v_new, v_changed, v_anon
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace LEFT JOIN land_fn l ON l.f = p.oid::regprocedure::text WHERE n.nspname = 'public';
  SELECT coalesce(jsonb_agg(l.f), '[]') INTO v_gone FROM land_fn l WHERE to_regprocedure(l.f) IS NULL;
  ${apply ? `IF jsonb_array_length(v_anon) > 0 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_anon) x WHERE split_part(x, '(', 1) <> ALL (ARRAY[${[...okAnon].map(a => `'${a}'`).join(',') || "''"}]::text[])) THEN
    RAISE EXCEPTION 'open to anon: % — nothing kept', v_anon; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) x WHERE x->>'t' <> ALL (ARRAY[${[...okRows].map(a => `'${a}'`).join(',') || "''"}]::text[])) THEN
    RAISE EXCEPTION 'rows came or went: % — nothing kept', v_rows; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_tables) x WHERE NOT (x->>'rls')::boolean OR (x->>'anon')::boolean) THEN
    RAISE EXCEPTION 'a table open: % — nothing kept', v_tables; END IF;` : `RAISE EXCEPTION 'DRY%', jsonb_build_object('rows', v_rows, 'tables', v_tables, 'new', v_new, 'changed', v_changed, 'gone', v_gone, 'anon', v_anon);`}
END
$land$;
COMMIT;
`
const file = path.resolve(process.argv[1], '..', `${version}-${apply ? 'apply' : 'dry'}.sql`)
fs.writeFileSync(file, out)
const run = (...a) => { try { return { ok: true, said: execFileSync('npx', ['--no-install', 'supabase', 'db', 'query', '--linked', '--project-ref', 'gixpptmfuryskbwkmiwz', '-o', 'json', ...a], { shell: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64e6 }) } } catch (e) { return { ok: false, said: String(e.stdout ?? '') + String(e.stderr ?? '') } } }
const t0 = Date.now(), r = run('-f', `"${file}"`), secs = ((Date.now() - t0) / 1000).toFixed(1)
if (!apply) {
  const m = /DRY(\{[\s\S]*\})/.exec(r.said.replace(/\\"/g, '"'))
  if (!m) { console.log('THE DRY RUN DID NOT COME THROUGH', secs + 's\n' + r.said.slice(0, 3000)); process.exit(1) }
  let depth = 0, end = 0; for (let i = 0; i < m[1].length; i++) { if (m[1][i] === '{') depth++; if (m[1][i] === '}' && --depth === 0) { end = i + 1; break } }
  const d = JSON.parse(m[1].slice(0, end))
  console.log(`dry run in ${secs}s — nothing kept\nrows: ${d.rows.map(x => `${x.t} ${x.was ?? '–'}→${x.now}`).join(', ') || 'as before'}\nnew tables: ${d.tables.map(t => `${t.t}${t.rls ? '' : ' NO RLS'}${t.anon ? ' ANON' : ''}${t.authenticated ? ' authenticated' : ''} policies ${t.policies}${t.audited ? '' : ' NOT IN audit_tables'}`).join(' · ') || 'none'}\nchanged (${d.changed.length}): ${d.changed.join(' ')}\nnew (${d.new.length}): ${d.new.join(' ')}\ngone: ${d.gone.join(' ') || 'none'}\nopened to anon: ${d.anon.join(' ') || 'none'}`)
} else {
  console.log(r.ok ? `applied in ${secs}s` : 'NOT APPLIED\n' + r.said.slice(0, 3000))
  if (!r.ok) process.exit(1)
}
const left = run(`"select count(*)::int as n, (select max(version) from supabase_migrations.schema_migrations) as last from supabase_migrations.schema_migrations where version = '${version}'"`)
console.log('record of it on production:', JSON.stringify(JSON.parse(left.said.slice(left.said.indexOf('{'))).rows[0]))
