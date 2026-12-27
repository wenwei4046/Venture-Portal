// Each rule taken out of the migration in turn: does the suite notice?
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
const R = 'C:/Users/wenwe/Venture Portal/.claude/worktrees/mv3-access/'
const f = R + 'supabase/migrations/20261227203000_marketing_performance_for_all.sql'
const own = fs.readFileSync(f, 'utf8')
const lf = own.replace(/\r\n/g, '\n')
const M = [
  ['the old rows stay', `DELETE FROM public.permission_page_tabs WHERE (page, tab_id) IN (`, `DELETE FROM public.permission_page_tabs WHERE false AND (page, tab_id) IN (`],
  ['the staff have no Ads', `('mkt_staff', 'mkt.perf_overview', 'view'), ('mkt_staff', 'mkt.perf_ads', 'view'),`, `('mkt_staff', 'mkt.perf_overview', 'view'),`],
  ['Ultimate has none', `WHERE t.key NOT IN ('mkt_manager', 'mkt_staff')`, `WHERE t.key NOT IN ('mkt_manager', 'mkt_staff', 'ultimate')`],
  ['no new version', `SET version = version + 1, updated_at = now()`, `SET updated_at = now()`],
  ['a new version every time', `   AND NOT EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.tab_id LIKE 'mkt.perf\\_%');`, `;`],
  ['no box asked', `WHERE NOT public.tab_box_closed_in(v_tabs, 'mkt.perf_' || p, 'view'));`, `WHERE true);`],
  ['no Marketing · View asked', `IF auth.uid() IS NULL OR NOT coalesce(public.has_any_action(ARRAY['marketing.view']), false) THEN`, `IF auth.uid() IS NULL THEN`],
  ['the pages asked by anybody', `REVOKE ALL ON FUNCTION public.mkt_perf_pages() FROM PUBLIC, anon, authenticated;`, ``],
  ['the outlets to anybody', `REVOKE ALL ON FUNCTION public.mkt_perf_outlets(date) FROM PUBLIC, anon;`, ``],
  ['the outlets with Products alone', `ELSE ARRAY['overview', 'ads'] END) THEN`, `ELSE ARRAY['overview', 'ads', 'products'] END) THEN`],
  ['the names of whoever served', `CASE WHEN 'overview' = ANY (v_open) THEN v.sales_person END`, `v.sales_person`],
  ['what was bought', `CASE WHEN v_open @> ARRAY['overview', 'products'] THEN v.products END`, `v.products`],
  ['the sheet’s link', `'erpBranch', b.erp_branch)`, `'erpBranch', b.erp_branch, 'sheetUrl', b.sheet_url)`],
  ['every ad account', `FROM lead_ad_accounts a WHERE a.account_id IN (SELECT unnest(b.ad_accounts) FROM report_branches b)`, `FROM lead_ad_accounts a`],
  ['a test chat', `WHERE c.id = ANY (v_chats) AND NOT c.is_test AND c.created_at >= v_since) x`, `WHERE c.created_at >= v_from) x`],
  ['a chat’s other visits', `CASE WHEN v.contact_id = ANY (v_chats) THEN v_first ELSE p_from END`, `p_from`],
  ['no floor for a visit', `CASE WHEN v.contact_id = ANY (v_chats) THEN v_first ELSE p_from END`, `CASE WHEN v.contact_id = ANY (v_chats) THEN '2000-01-01'::date ELSE p_from END`],
  ['a deal by the day they wrote', `AND greatest(k.created_at, k.won_at, k.start_at) >= v_from`, `AND k.created_at >= v_from`],
  ['a visit by the day they came', `AND greatest(v.visit_on, v.purchase_on) >= CASE WHEN`, `AND v.visit_on >= CASE WHEN`],
  ['further than 400 days', `  IF p_from < v_first THEN
    RAISE EXCEPTION 'The outlets are read at most 400 days back.' USING ERRCODE = '22023';
  END IF;
`, ``],
  ['the report whatever is open', `v_mkt boolean := public.mkt_perf_pages() @> ARRAY['overview', 'ads', 'products'];`, `v_mkt boolean := coalesce(public.has_any_action(ARRAY['marketing.view']), false);`],
  ['the report without Overview', `v_mkt boolean := public.mkt_perf_pages() @> ARRAY['overview', 'ads', 'products'];`, `v_mkt boolean := public.mkt_perf_pages() @> ARRAY['ads', 'products'];`],
  ['the report with every page', `v_mkt boolean := public.mkt_perf_pages() @> ARRAY['overview', 'ads', 'products'];`, `v_mkt boolean := public.mkt_perf_pages() @> ARRAY['overview', 'ads', 'products', 'social'];`],
  ['the report with two pages', `@> ARRAY['overview', 'ads', 'products'];$q$);`, `@> ARRAY['overview', 'ads'];$q$);`],
  ['what was in an order', `OR 'products' = ANY (v_pages);$q$);`, `OR true;$q$);`],
  ['the orders with the posts', `OR v_pages && ARRAY['overview', 'ads', 'products'];`, `OR v_pages && ARRAY['overview', 'ads', 'products', 'social'];`],
  ['the prices without Products', `OR 'products' = ANY (public.mkt_perf_pages())
          OR EXISTS$q$);`, `OR cardinality(public.mkt_perf_pages()) > 0
          OR EXISTS$q$);`],
  ['what sells with any page', `IF NOT ('products' = ANY (public.mkt_perf_pages())) THEN`, `IF NOT (cardinality(public.mkt_perf_pages()) > 0) THEN`],
  ['a code whatever its letters', `AND upper(btrim(e.item_code)) = upper(btrim(x.l ->> 'c')) AND e.item_code = x.l ->> 'c'$q$);`, `AND upper(btrim(e.item_code)) = upper(btrim(x.l ->> 'c'))$q$);`],
  ['the copy without its hour', `, 'at', floor(extract(epoch FROM s.fetched_at))))`, `))`],
  ['the copy’s days of nothing left out', `WHERE s.day >= p_from AND s.account_id IN (SELECT unnest(b.ad_accounts) FROM report_branches b)), '[]'::jsonb),`, `WHERE s.day >= p_from AND s.account_id IN (SELECT unnest(b.ad_accounts) FROM report_branches b) AND s.funnel + s.branding > 0), '[]'::jsonb),`],
]
const only = process.argv.slice(2).map(Number)
try {
  for (const [i, [what, a, b]] of M.entries()) {
    if (only.length && (i < only[0] || i >= only[1])) continue
    const n = lf.split(a).length - 1
    if (n !== 1) { console.log('??', what, n); continue }
    fs.writeFileSync(f, lf.replace(a, () => b))
    let said = 'NOT NOTICED'
    try { execFileSync('node', ['validate-marketing-performance-for-all.mjs'], { cwd: R + 'tests/member-sql', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000, maxBuffer: 64e6 }) } catch (e) {
      const t = String(e.stderr) + String(e.stdout)
      said = 'noticed: ' + (/ERR_ASSERTION\]: ([^\n]+)/.exec(t)?.[1] ?? /error: ([^\n]+)/.exec(t)?.[1] ?? 'failed').slice(0, 110)
    }
    console.log(String(i).padStart(2), what.padEnd(34), said)
  }
} finally { fs.writeFileSync(f, own) }
