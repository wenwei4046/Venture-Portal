# #1383, what the first report lacks (read at f8b12a804)

## Only suspected, not checked
1. `supabase/migrations/20261227235000_marketing_campaign_picks.sql:62-88` (mkt_campaign_kit's `models`) · Time on production. It runs mkt_product_rows for every active company on each opening of a campaign or of New Campaign (`src/lib/marketing/server.ts:325`, `src/components/mkt/campaign/kit.ts:20`), working out all of 2990's photos and stories. Check: time one call as a signed-in user (prod-rows.mjs refuses the portal's own functions).
2. `src/components/mkt/claim/Write.tsx:196` with `:59-72` · A bank typed, then Send pressed at once: taking the name moves the focus to Account no. and may scroll the window between press and release. Check in a real browser that the click on Send still lands.
3. `mv3-names`: `supabase/migrations/20261227234500_marketing_names_and_companies.sql` and `tests/member-sql/validate-marketing-names-and-companies.mjs` · Both PRs swap a statement (different ones) in mkt_campaign_kit. Check, with both merged, that neither SQL suite nor header relies on the other's old md5 of it.

## Corrections to the first report
- Findings 3 and 7: the probes ran the form's logic only, not the window. Finding 4's probe showed the companies offered; the refusal itself comes from the PR's SQL suite.
- Whether production holds a draft with a campaign or a sold line: I asked, but the answer was not clearly seen. Ask again: SELECT id, data->'to' FROM mkt_new_drafts WHERE coalesce(data->'to','{}'::jsonb) <> '{}'::jsonb

## Start here (not looked at)
1. A real browser: nothing was seen in one; all by reading, happy-dom and PGlite.
2. The phone (`src/components/mkt-app` and the same pages at phone width): the Add button, the keyboard's Done, the company row when held. Only read.
3. createMktTask called directly with another company than its campaign's. By reading: the task is made, the link refused, nobody told.
4. A sold line whose company is stopped, end to end; two windows on one draft.
5. The PR's own Vitest files were not run as a whole; CSS, DESIGN.md and the rules text only skimmed.

Probes: scratchpad/a/rv-campaign3 (q.test.tsx, t.test.ts, vitest.config.mjs; results out.txt, out2.txt). They need a node_modules junction to the worktree's, which was removed.
