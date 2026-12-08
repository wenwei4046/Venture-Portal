-- 2026-12-08 — a refusal the app shows is never SQLSTATE 40001: a stale save that took the portal down.
--
-- WHAT HAPPENED. From 16:25 (office time) two people had Marketing's Workflow Builder open on one template
-- (Video · Standard). One saved; the other's next save was refused, as it should be — "LOKE KAI YEE changed this
-- template since you opened it — reload to see it." — raised by mkt_workflow_save USING ERRCODE = '40001'.
-- 40001 is serialization_failure: the code that tells a client "nothing is wrong — run the transaction again".
-- PostgREST runs every request inside hasql-transaction's transaction, which does just that: it runs a transaction
-- that fails with 40001 again, at once, with no limit. The draft count never comes back, so each stale save ran
-- again about ten times a second for ever, holding one of PostgREST's connections. Its HTTP request never answered,
-- so the builder never learned the draft was stale and kept saving as the person typed — another request, another
-- connection held. By 16:45 all 30 were held: about 340 transactions a second rolled back, the database's CPU stood
-- at 100 %, and every other request — the portal, the Revenue app, the CRM, Meta's webhooks, the ERP's feed — waited
-- for a connection and got 504 (PGRST003, "Timed out acquiring connection from connection pool") until 20:09, when
-- this file's change went onto production by hand: 47 HTTP requests had become millions of transactions. Meta and
-- the ERP deliver again what was refused (their deliveries were answered 5xx).
--
-- THE RULE. A function never raises 40001 (or 40P01) itself. A "changed since you opened it" refusal is PT409 —
-- PostgREST answers it HTTP 409 Conflict, and nothing runs it again. Its words are unchanged: Marketing's actions
-- show the database's message (lib/marketing/actions.ts › words) and the builders tell a stale draft by its words
-- (/since you opened it/); Rules › KPI items and the Product List pass PT409's message through as they passed
-- 40001's. src/lib/conflict-errcode.test.ts refuses 40001 / 40P01 in every migration after this one.
--
-- WHAT THIS DOES. Every public function whose body raises USING ERRCODE = '40001' is made again from its OWN
-- definition (pg_get_functiondef — what the database runs, never a copy from this folder) with that clause swapped
-- for PT409; owner, SECURITY DEFINER, search_path, grants and comments are kept by CREATE OR REPLACE. A function
-- holding '40001' in any other form stops it before anything changes. Run again, it changes nothing.
--
-- Production, 2026-12-08: applied 20:08 – 20:10 (office time) as this DO block — mkt_workflow_save first, the
-- rest a minute later — then recorded in schema_migrations from this file. md5(prosrc) before → after:
--   mkt_workflow_save(uuid,integer,jsonb)              08da8824… → 0e8d4986…
--   mkt_workflow_publish(uuid,integer)                  5dc39fb0… → 1b180a5f…
--   mkt_workflow_delete(uuid,integer)                   98b7fd26… → 97813041…
--   mkt_minutes_save(uuid,integer,jsonb)               ba42d890… → f66575a6…
--   mkt_minutes_publish(uuid,integer)                   69c5a617… → 49a59038…
--   mkt_minutes_fill(uuid,integer,jsonb)               8e195c33… → e3192850…
--   mkt_minutes_send(uuid,integer)                      59025385… → 82cda4e9…
--   mkt_minutes_delete(uuid,integer)                    6df5cce1… → 7a9b6a38…
--   mkt_minutes_discard(uuid,integer)                   90668580… → b90e7bed…
--   mkt_product_save(uuid,integer,jsonb)               1714a40c… → e32a5058…
--   mkt_product_publish(uuid,integer)                   6ee9dca1… → 3425922c…
--   mkt_product_delete(uuid,integer)                    42ef3cc4… → 2d1335a3…
--   mkt_new_draft_save(uuid,integer,jsonb)             930317d0… → 0beb8287…
--   mkt_item_columns_order(uuid[])                      48e4d521… → 20a56d7d…
--   mkt_quote_save(uuid,integer,jsonb)                 47e38acd… → ed46736b…
--   mkt_quote_send(uuid,integer)                        4c94baa8… → 7b7ba447…
--   mkt_quote_accept(uuid,integer)                      ca4718a0… → 556b07e2…
--   mkt_quote_delete(uuid,integer)                      de71f07a… → 7cfbadf0…
--   catalogue_save_kpi_items(uuid,jsonb,jsonb,uuid[])  60457794… → 362291ee…   (two raises)
-- tests/member-sql/validate-conflicts-pt409.mjs runs this file verbatim.

DO $conflicts_pt409$
DECLARE
  pat text := 'USING ERRCODE = ''40001''';
  rep text := 'USING ERRCODE = ''PT409''';
  f   record;
  d   text;
  n   int;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace ns ON ns.oid = p.pronamespace
    WHERE ns.nspname = 'public' AND p.prosrc LIKE '%''40001''%'
    ORDER BY 1
  LOOP
    d := pg_get_functiondef(f.sig);
    n := (length(d) - length(replace(d, pat, ''))) / length(pat);
    IF n = 0 OR position('''40001''' IN replace(d, pat, rep)) > 0 THEN
      RAISE EXCEPTION '%: 40001 appears in a form other than "%" — change it by hand', f.sig, pat;
    END IF;
    EXECUTE replace(d, pat, rep);
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
    WHERE ns.nspname = 'public' AND p.prosrc LIKE '%''40001''%'
  ) THEN
    RAISE EXCEPTION 'a public function still raises 40001';
  END IF;
END
$conflicts_pt409$;
