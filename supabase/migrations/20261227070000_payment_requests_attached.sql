-- 20261227070000_payment_requests_attached.sql
-- 2026-12-27 — Marketing View v2, Claim (docs/design_handoff_marketing_view_v2/notes/12, 19): the same requests, the same
-- approvals, the same way through Finance; Marketing's view asks what each one was for.
--
--   payment_requests.mkt_project_id    the task it is attached to (a task of one's own, a run, a product project)
--   payment_requests.mkt_campaign_id   …or the campaign
--   payment_requests.mkt_unattached    …or None, chosen. Never two of the three. None of them: it was not asked — a request
--                                      sent from another view, or from the phone.
--
-- Three live functions change, by statements swapped in PRODUCTION's body (read 2026-12-27, md5(prosrc)):
--   payment_request_save(uuid, jsonb, boolean)   af9853dea5b8149cf3063311b9af620a
--     p_data may carry four things more. A page that does not send them — every other view's, the phone's, the one that runs
--     until this release is loaded — saves exactly as before, and leaves the attachment that is there.
--       attach    { kind: 'task' | 'campaign', id } · { kind: 'none' } · null for not chosen yet
--       id        its own id, a new one's given by its window before it is made: pressed again after its answer was lost on the
--                 way, it is found, and never made, or paid, twice. One that was sent meanwhile, or cancelled, is answered as it
--                 stands with `already`: what the window has now is NOT in it, and the window says so
--       seen      its updated_at as the window read it: changed since, in another window or on another computer, it is refused
--                 (PT409), and nothing typed on either side is lost
--       filesAll  its files are the ones it names, and no other: neither another window's invoice, nor one that was taken off
--                 after an answer was lost
--   payment_request_approve(uuid[])              ee072040e90c0d340c15b5379a30b9ca
--     → payment_request_approve(uuid[], jsonb DEFAULT NULL): `p_seen`, the version of each as whoever says yes read it
--     ({ id: updated_at }), checked under its lock — sent back meanwhile, changed and sent again, it is another amount (PT409).
--     A call without it — every other view's, the phone's, the running app's — is as before. The same grants.
--   payment_requests_json(uuid[])                5d8eb0d1d697ab271f1e5f2af9e3c1ca
--     says also: attached / unattached, whose request it is (their People record, for the face), the day it was paid, whether
--     its payee was paid into another account before, and each file's place in the bucket (the reader opens it under their own
--     session: the bucket's policy asks payment_request_object_readable, as before).
-- Nothing else moves: who may send, the approval before Finance, the voucher, the shares and every refusal are as they were.
-- No new function beside these. Safe to run twice. PGlite: tests/member-sql/validate-marketing-claim.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── What it was for ─────────────────────────────────────────────────────────────────────────────────────────────────

-- A task or a campaign that is deleted keeps its row (deleted_at), and so its name here; one ever taken out of the database
-- lets its requests go.
ALTER TABLE public.payment_requests
  ADD COLUMN IF NOT EXISTS mkt_project_id  uuid REFERENCES public.mkt_projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mkt_campaign_id uuid REFERENCES public.mkt_campaigns(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS mkt_unattached  boolean NOT NULL DEFAULT false;
ALTER TABLE public.payment_requests DROP CONSTRAINT IF EXISTS payment_requests_attached_once;
ALTER TABLE public.payment_requests ADD CONSTRAINT payment_requests_attached_once
  CHECK (num_nonnulls(mkt_project_id, mkt_campaign_id) + mkt_unattached::integer <= 1);
COMMENT ON COLUMN public.payment_requests.mkt_project_id IS 'The Marketing task it was for (2026-12-27); never together with a campaign.';
COMMENT ON COLUMN public.payment_requests.mkt_campaign_id IS 'The Marketing campaign it was for (2026-12-27); never together with a task.';
COMMENT ON COLUMN public.payment_requests.mkt_unattached IS 'None was chosen: it is for no task and no campaign. False with neither: it was not asked.';
CREATE INDEX IF NOT EXISTS payment_requests_project ON public.payment_requests (mkt_project_id) WHERE mkt_project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_requests_campaign ON public.payment_requests (mkt_campaign_id) WHERE mkt_campaign_id IS NOT NULL;
-- What this department paid the same payee before (accountMoved, below).
CREATE INDEX IF NOT EXISTS payment_requests_payee ON public.payment_requests (department_id, lower(btrim(payee_name)), submitted_at DESC)
  WHERE kind = 'direct_pay';

-- ── Saved, and sent ─────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$  v_hc        boolean := coalesce(p_data -> 'byHeadcount' = 'true'::jsonb, false);$q$,
$q$  v_hc        boolean := coalesce(p_data -> 'byHeadcount' = 'true'::jsonb, false);
  -- 2026-12-27: its own id as its window has it; what it is for.
  v_key       uuid;
  v_way       text;
  v_for       uuid;$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$  -- Files are checked before anything is written.
  PERFORM public.payment_request_files_check(p_data -> 'files');$q$,
$q$  -- Its window gave it its id (2026-12-27): pressed again after its answer was lost, it is found and never made twice — a
  -- draft, or one sent back, is written on. Sent meanwhile, by that press or from another window, or cancelled: nothing of
  -- this goes into it; it is answered as it stands (`already`). Two presses at once wait for each other.
  IF (p_data ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND (v_id IS NULL OR v_id::text = lower(p_data ->> 'id')) THEN
    v_key := (p_data ->> 'id')::uuid;
    PERFORM pg_advisory_xact_lock(hashtextextended('payment-request:' || v_key::text, 0));
    SELECT * INTO r FROM public.payment_requests WHERE id = v_key FOR UPDATE;
    IF FOUND THEN
      IF r.requester_id <> v_me THEN
        RAISE EXCEPTION 'Request not found.' USING ERRCODE = '42501';
      END IF;
      IF r.status NOT IN ('draft', 'rejected') THEN
        RETURN (public.payment_requests_json(ARRAY[v_key]) -> 0) || jsonb_build_object('already', true);
      END IF;
      v_id := v_key;
    END IF;
  END IF;
  IF v_id IS NOT NULL AND jsonb_typeof(p_data -> 'files') = 'array' THEN
    -- It names every file it has (`filesAll`): any other is taken off — another window's, or one its window took off again.
    IF p_data -> 'filesAll' = 'true'::jsonb THEN
      p_data := p_data || jsonb_build_object('removeFiles', coalesce((
        SELECT jsonb_agg(x.id) FROM public.payment_request_files x
         WHERE x.request_id = v_id AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_data -> 'files') f WHERE f.value ->> 'path' = x.path)), '[]'::jsonb));
    END IF;
    -- …and one that is on it already is not filed again.
    p_data := p_data || jsonb_build_object('files', coalesce((
      SELECT jsonb_agg(f.value ORDER BY f.ordinality) FROM jsonb_array_elements(p_data -> 'files') WITH ORDINALITY f
       WHERE NOT EXISTS (SELECT 1 FROM public.payment_request_files x WHERE x.request_id = v_id AND x.path = f.value ->> 'path')), '[]'::jsonb));
  END IF;
  -- Files are checked before anything is written.
  PERFORM public.payment_request_files_check(p_data -> 'files');$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$    INSERT INTO public.payment_requests (requester_id, staff_id, requester_name, department_id, kind)
    VALUES (v_me, m.staff_id, m.staff_name, m.department_id, v_kind)$q$,
$q$    INSERT INTO public.payment_requests (id, requester_id, staff_id, requester_name, department_id, kind)
    VALUES (coalesce(v_key, gen_random_uuid()), v_me, m.staff_id, m.staff_name, m.department_id, v_kind)$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$      RAISE EXCEPTION 'This request is with Finance — it can no longer be changed. Cancel it to send another.' USING ERRCODE = '22023';
    END IF;$q$,
$q$      RAISE EXCEPTION 'This request is with Finance — it can no longer be changed. Cancel it to send another.' USING ERRCODE = '22023';
    END IF;
    -- On the version its window read (2026-12-27); one that does not say which saves as before.
    IF nullif(p_data ->> 'seen', '') IS NOT NULL AND r.updated_at IS DISTINCT FROM (p_data ->> 'seen')::timestamptz THEN
      RAISE EXCEPTION 'It was changed somewhere else since you opened it.' USING ERRCODE = 'PT409';
    END IF;$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$  PERFORM public.payment_request_file_in(v_id, p_data -> 'files');$q$,
$q$  PERFORM public.payment_request_file_in(v_id, p_data -> 'files');

  -- What it is for (2026-12-27): a task or a campaign of Marketing's, None, or not chosen yet. A page that does not ask leaves
  -- what is there; one deleted since stays on the request it is on already.
  IF p_data ? 'attach' THEN
    v_way := p_data -> 'attach' ->> 'kind';
    IF v_way IS NOT NULL AND v_way NOT IN ('task', 'campaign', 'none') THEN
      RAISE EXCEPTION 'Attach it to a task, a campaign or none.' USING ERRCODE = '22023';
    END IF;
    IF v_way IN ('task', 'campaign') THEN
      IF NOT coalesce(public.has_any_action(ARRAY['marketing.view']), false) THEN
        RAISE EXCEPTION 'Marketing is not open to your account.' USING ERRCODE = '42501';
      END IF;
      v_for := CASE WHEN (p_data -> 'attach' ->> 'id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    THEN (p_data -> 'attach' ->> 'id')::uuid END;
      IF v_way = 'task' AND NOT EXISTS (
           SELECT 1 FROM public.mkt_projects p WHERE p.id = v_for AND (p.deleted_at IS NULL OR EXISTS (
             SELECT 1 FROM public.payment_requests x WHERE x.id = v_id AND x.mkt_project_id = p.id))) THEN
        RAISE EXCEPTION 'That task is not there any more — pick another.' USING ERRCODE = '22023';
      END IF;
      IF v_way = 'campaign' AND NOT EXISTS (
           SELECT 1 FROM public.mkt_campaigns c WHERE c.id = v_for AND (c.deleted_at IS NULL OR EXISTS (
             SELECT 1 FROM public.payment_requests x WHERE x.id = v_id AND x.mkt_campaign_id = c.id))) THEN
        RAISE EXCEPTION 'That campaign is not there any more — pick another.' USING ERRCODE = '22023';
      END IF;
    END IF;
    UPDATE public.payment_requests
       SET mkt_project_id = CASE WHEN v_way = 'task' THEN v_for END, mkt_campaign_id = CASE WHEN v_way = 'campaign' THEN v_for END,
           mkt_unattached = coalesce(v_way = 'none', false)
     WHERE id = v_id;
  END IF;$q$);

-- ── Approved, as it was read ────────────────────────────────────────────────────────────────────────────────────────

-- The version of each comes after the ids, with a default: whoever does not say one is answered as before.
DO $do$
DECLARE
  v_sig regprocedure := to_regprocedure('public.payment_request_approve(uuid[])');
  v_def text;
BEGIN
  IF v_sig IS NULL THEN
    RETURN;  -- it has it already
  END IF;
  v_def := replace(pg_get_functiondef(v_sig), 'payment_request_approve(p_ids uuid[])', 'payment_request_approve(p_ids uuid[], p_seen jsonb DEFAULT NULL::jsonb)');
  IF position('p_seen jsonb DEFAULT NULL::jsonb' IN v_def) = 0 THEN
    RAISE EXCEPTION '% is not written as expected', v_sig;
  END IF;
  DROP FUNCTION public.payment_request_approve(uuid[]);
  EXECUTE v_def;
END
$do$;
REVOKE ALL ON FUNCTION public.payment_request_approve(uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_request_approve(uuid[], jsonb) TO authenticated, service_role;

SELECT pg_temp.swap_check('public.payment_request_approve(uuid[], jsonb)',
$q$    RAISE EXCEPTION 'A request is no longer waiting for your approval — reload and try again.';
  END IF;$q$,
$q$    RAISE EXCEPTION 'A request is no longer waiting for your approval — reload and try again.';
  END IF;
  -- On the version that was read (2026-12-27): sent back meanwhile, changed and sent again, it is another amount, and nobody
  -- says yes to what they have not seen. One whose version is not said is not read either.
  IF p_seen IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.payment_requests r
        WHERE r.id = ANY (p_ids) AND r.updated_at IS DISTINCT FROM (p_seen ->> r.id::text)::timestamptz) THEN
    RAISE EXCEPTION 'It was changed since you opened it. Please read it again.' USING ERRCODE = 'PT409';
  END IF;$q$);

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$  v_bank boolean := coalesce(public.sees_sensitive('bank'), false);$q$,
$q$  v_bank boolean := coalesce(public.sees_sensitive('bank'), false);
  -- What it is for is Marketing's: said to whoever reads Marketing, and to whoever sent it.
  v_mkt  boolean := coalesce(public.has_any_action(ARRAY['marketing.view']), false);$q$);

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$'kind', f.kind, 'name', f.name,$q$,
$q$'kind', f.kind, 'name', f.name, 'path', f.path,$q$);

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$             'pvId', r.pv_id, 'pvNo', v.voucher_no, 'pvStatus', v.status,$q$,
$q$             'pvId', r.pv_id, 'pvNo', v.voucher_no, 'pvStatus', v.status,
             'requesterStaffId', r.staff_id,
             -- The day the money went, as its voucher says it.
             'paidOn', CASE WHEN r.status = 'paid' THEN coalesce(v.payment_date, (v.executed_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date) END,
             -- A payment not paid yet whose payee this department paid before, the last time into another account.
             'accountMoved', CASE WHEN r.kind = 'direct_pay' AND r.status IN ('pending_approval', 'with_finance', 'in_pv', 'rejected') THEN coalesce((
               SELECT lower(regexp_replace(x.payee_account_no, '[^0-9A-Za-z]', '', 'g')) <> lower(regexp_replace(r.payee_account_no, '[^0-9A-Za-z]', '', 'g'))
                 FROM public.payment_requests x
                WHERE x.kind = 'direct_pay' AND x.department_id = r.department_id AND lower(btrim(x.payee_name)) = lower(btrim(r.payee_name))
                  AND x.submitted_at < r.submitted_at AND x.id <> r.id AND x.payee_account_no IS NOT NULL
                  AND x.status IN ('pending_approval', 'with_finance', 'in_pv', 'paid')
                ORDER BY x.submitted_at DESC, x.id LIMIT 1), false) END,
             -- What it is for (2026-12-27), as it stands now: a task with its step and its day, and the campaign it is part of —
             -- its own link first, then its project's, then its series'; a campaign with its days. `gone`: it was deleted.
             'unattached', r.mkt_unattached,
             'attached', CASE WHEN NOT (v_mkt OR r.requester_id = v_me) THEN NULL
               WHEN r.mkt_campaign_id IS NOT NULL THEN (
                 SELECT jsonb_build_object('kind', 'campaign', 'id', c.id, 'code', c.code, 'name', c.name, 'gone', c.deleted_at IS NOT NULL,
                          'co', jsonb_build_object('code', b.code, 'name', b.name, 'dot', b.dot), 'from', c.starts_on, 'until', c.ends_on)
                   FROM public.mkt_campaigns c JOIN public.mkt_subsidiaries b ON b.id = c.subsidiary_id
                  WHERE c.id = r.mkt_campaign_id)
               WHEN r.mkt_project_id IS NOT NULL THEN (
                 SELECT jsonb_build_object('kind', 'task', 'id', p.id, 'code', p.track_id, 'name', p.title, 'gone', p.deleted_at IS NOT NULL,
                          'co', jsonb_build_object('code', b.code, 'name', b.name, 'dot', b.dot), 'status', p.status,
                          'step', g.name, 'due', coalesce(g.due_on, p.due_on),
                          'campaign', (
                            SELECT jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'co', jsonb_build_object('code', cb.code, 'name', cb.name, 'dot', cb.dot))
                              FROM public.mkt_campaign_links k
                              JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL
                              JOIN public.mkt_subsidiaries cb ON cb.id = c.subsidiary_id
                             WHERE k.project_id IN (p.id, p.parent_id, p.series_id)
                             ORDER BY CASE k.project_id WHEN p.id THEN 0 WHEN p.parent_id THEN 1 ELSE 2 END, k.seq LIMIT 1))
                   FROM public.mkt_projects p
                   LEFT JOIN public.mkt_subsidiaries b ON b.id = p.subsidiary_id
                   LEFT JOIN public.mkt_stages g ON g.project_id = p.id AND g.idx = p.cur AND p.status = 'active'
                  WHERE p.id = r.mkt_project_id) END,$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
