-- 20261227213000_payment_requests_edited.sql
-- 2026-12-27 — Claim, as the user answered it the same morning (.claude/rules/marketing/marketing-view.md › CLAIM, EDITED):
--   7  "看到整个号码比较好"                                  whoever decides a request reads the whole account that was typed on it, to
--                                                             hold it against the paper; a salary account, HR's, stays its last four
--   8  "可以加回来"                                         several approved, or sent back, at once
--   9  "送出的 claim 可以按 edit，但是 of course 它会显示曾经被 edit 过了"   one that was sent may be edited, and says so for good
--
--   payment_request_edits   an edit of a request that was sent: who, when, how it stood, the yes it undid, all of it before and
--                           all of it since — and every file either names, so that one taken off can still be opened. Function-only.
--                           From the first sending on: what is changed after a send-back too. What it was when it came back is kept
--                           the first time it is written on, and becomes an edit when it goes again as something else.
--
-- Changed by statements swapped in PRODUCTION's body (read 2026-12-27 after 20261227070000, md5(prosrc)):
--   payment_request_save(uuid, jsonb, boolean)          416e0e6f80987ca72920c6005d257a58
--     p_data may carry one thing more:
--       edit      the edit's own id, given by its window. Only with p_submit, `id` and `seen`. It waits for its yes, or for
--                 Finance, with no voucher: it is written as it now stands and goes on waiting — for a yes again where it had
--                 one. Changed, approved or sent back since `seen`: refused (PT409), in words of what happened; the yes wins.
--                 In a voucher, or with a share billed back already: refused. Nothing changed: refused, and nothing is written.
--                 Pressed again after its answer was lost, it is found, and answered `already`.
--     It keeps its number and the day it was sent, and is none of the thirty a day (fifty edits a day are its own limit).
--     A call without `edit` is answered as before: one that was sent is `already`, and nothing goes into it. One that was sent back
--     and goes again changed has an edit of it written down; whoever is asked is told that it was edited, and from what. A campaign,
--     a department or a person given another name meanwhile is no change of it.
--   payment_requests_json(uuid[])                       b6f9710b867fc9712dfc07f34e23de1d
--     says `edits`; the account whole also for whoever decides it (Claims · Approve at their department, one that went to them
--     for a yes) — where somebody typed it: a salary account is HR's, and its last four without sees_sensitive('bank'), which is
--     what it was; `accountMoved` counts from its last edit.
--   payment_request_approve(uuid[], jsonb)              4a40fdcce6c55717d2a1b759387f0cff
--     names what it refuses; one that was edited is approved only on the version that was read.
--   payment_request_send_back(uuid[], text)             416676c90d576dd65400f92f4b8243d3   → (uuid[], text, jsonb DEFAULT NULL)
--     the same: `p_seen` as approve has it.
--   payment_requests_attach_pv(uuid[], uuid, jsonb)     d2e74bcb542d9d15f9d91aa38d2c4d46   → (uuid[], uuid, jsonb, jsonb DEFAULT NULL, jsonb DEFAULT NULL)
--     `p_seen`: the version Finance's window was filled in from. One edited since is another amount, or another account: refused
--     (PT409) under the lock, and so is one that was edited where no version is said. And the voucher itself is held against
--     them: another sum, or another payee, than they say now is refused — unless `p_instead` says that very sum and payee: what
--     the window showed beside the other ones Finance typed. And two payees, or two accounts, are never one voucher: what
--     payment_requests_for_pv says to the window is asked here too, of every call.
--   payment_request_reject(uuid, text)                  39ef072a1aa3465178b6f3ee372b2531   → (uuid, text, jsonb DEFAULT NULL)
--     Finance's no: `p_seen`, as the approver's.
--   payment_request_object_readable(text)               c9ec8ae3fd40767d4e84327d456abf76
--   payment_request_object_removable(text)              9ca24ab193cc6f9d843d540fa131f729
--     a file an edit took off is still read by whoever reads the request, and stays.
-- New, nobody's to call: payment_request_snap, payment_request_asks, payment_request_snap_read, payment_request_edit_may,
-- payment_request_before, payment_request_unread, payment_request_not_waiting, payment_requests_pv_otherwise. The same grants everywhere. The running app
-- calls none of it differently.
-- Safe to run twice. PGlite: tests/member-sql/validate-payment-requests-edited.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  -- What stands before a statement — its indent, the end of the line above — is the body's own, and stays.
  v_old   text := ltrim(p_old, E' \n');
  v_new   text := ltrim(p_new, E' \n');
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, v_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  v_pat := regexp_replace(regexp_replace(v_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, v_new);
END
$fn$;

-- ── What was edited ─────────────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.payment_request_edits (
  -- Given by the window it was made in: one press, one edit.
  id          uuid PRIMARY KEY,
  request_id  uuid NOT NULL REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  edited_by   uuid NOT NULL REFERENCES public.users(id),
  edited_name text NOT NULL CHECK (length(btrim(edited_name)) BETWEEN 1 AND 200),
  edited_at   timestamptz NOT NULL DEFAULT now(),
  from_status text NOT NULL CHECK (from_status IN ('pending_approval', 'with_finance', 'rejected')),
  approved_by uuid REFERENCES public.users(id),
  approved_at timestamptz,
  was         jsonb NOT NULL,
  -- None yet: it was sent back, and is being put right.
  became      jsonb,
  paths       text[] NOT NULL DEFAULT '{}'
);
COMMENT ON TABLE public.payment_request_edits IS 'Each edit of a payment request after it was sent (2026-12-27): who, when, the yes it undid, all of it before and since. Written by payment_request_save alone; never changed — but for the one of a request that came back, which waits here for what it becomes.';
COMMENT ON COLUMN public.payment_request_edits.approved_by IS 'Whoever had approved it: that yes was for what it was.';
COMMENT ON COLUMN public.payment_request_edits.paths IS 'Every file it had or has: still opened by whoever reads the request, and nobody''s to remove.';
CREATE INDEX IF NOT EXISTS payment_request_edits_request ON public.payment_request_edits (request_id, edited_at);
CREATE UNIQUE INDEX IF NOT EXISTS payment_request_edits_open ON public.payment_request_edits (request_id) WHERE became IS NULL;
CREATE INDEX IF NOT EXISTS payment_request_edits_by ON public.payment_request_edits (edited_by, edited_at DESC);
CREATE INDEX IF NOT EXISTS payment_request_edits_paths ON public.payment_request_edits USING gin (paths);

ALTER TABLE public.payment_request_edits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_request_edits FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('payment_request_edits', 'Payment request edits', 'Payments', '{}', 'none',
  p_reason => 'It is the history itself: a row an edit, written once and never changed; the request''s own line records the change too');

-- A request as an edit keeps it: what is paid, to whom and into which account, what for, its files, who bears it, what it is
-- attached to. By headcount the shares are Finance's, not its sender's.
CREATE OR REPLACE FUNCTION public.payment_request_snap(p_request uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (
    SELECT jsonb_build_object(
             'kind', r.kind, 'departmentId', r.department_id, 'departmentName', d.name, 'total', r.total,
             'payToSalary', r.pay_to_salary, 'payeeName', r.payee_name, 'payeeStaffId', r.payee_staff_id,
             'payeeBank', r.payee_bank, 'payeeAccount', r.payee_account_no,
             'items', coalesce((SELECT jsonb_agg(jsonb_build_object('description', i.description, 'amount', i.amount) ORDER BY i.sort, i.id)
                                  FROM public.payment_request_items i WHERE i.request_id = r.id), '[]'::jsonb),
             'files', coalesce((SELECT jsonb_agg(jsonb_build_object('name', f.name, 'path', f.path, 'contentType', f.content_type, 'size', f.size)
                                                 ORDER BY f.created_at, f.id)
                                  FROM public.payment_request_files f WHERE f.request_id = r.id), '[]'::jsonb),
             'byHeadcount', r.by_headcount,
             'shares', CASE WHEN r.by_headcount THEN '[]'::jsonb ELSE coalesce((
                         SELECT jsonb_agg(jsonb_build_object(
                                  'party', s.party, 'partyId', coalesce(s.department_id, s.company_id),
                                  'who', CASE WHEN s.party = 'company' THEN c.name WHEN coalesce(sd.is_internal, false) THEN 'Venture' ELSE sd.name END,
                                  'amount', s.amount, 'percent', s.percent) ORDER BY s.sort, s.id)
                           FROM public.payment_request_shares s
                           LEFT JOIN public.departments sd ON sd.id = s.department_id
                           LEFT JOIN public.companies c ON c.id = s.company_id
                          WHERE s.request_id = r.id), '[]'::jsonb) END,
             'unattached', r.mkt_unattached,
             'attached', CASE
               WHEN r.mkt_campaign_id IS NOT NULL THEN (SELECT jsonb_build_object('kind', 'campaign', 'id', x.id, 'code', x.code, 'name', x.name)
                                                          FROM public.mkt_campaigns x WHERE x.id = r.mkt_campaign_id)
               WHEN r.mkt_project_id IS NOT NULL THEN (SELECT jsonb_build_object('kind', 'task', 'id', x.id, 'code', x.track_id, 'name', x.title)
                                                         FROM public.mkt_projects x WHERE x.id = r.mkt_project_id) END)
      FROM public.payment_requests r
      JOIN public.departments d ON d.id = r.department_id
     WHERE r.id = p_request);
END
$fn$;

-- …as two of them are compared: by what the request itself holds. The name of a department, of a campaign or a task, of a person on
-- HR's list is kept beside its id to be read, and is somebody else's to change.
CREATE OR REPLACE FUNCTION public.payment_request_asks(p_snap jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN (p_snap - 'departmentName') || jsonb_build_object(
    'payeeName', CASE WHEN p_snap ->> 'payeeStaffId' IS NULL THEN p_snap ->> 'payeeName' END,
    'attached', p_snap -> 'attached' ->> 'id',
    'shares', coalesce((SELECT jsonb_agg(s.value - 'who' ORDER BY s.ordinality) FROM jsonb_array_elements(p_snap -> 'shares') WITH ORDINALITY s), '[]'::jsonb));
END
$fn$;

-- …as one reads it: the account by the request's own rule, what it is attached to only for whoever is told that.
CREATE OR REPLACE FUNCTION public.payment_request_snap_read(p_snap jsonb, p_mine boolean, p_bank boolean, p_decides boolean, p_mkt boolean, p_staff uuid)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  -- A salary account is HR's: nobody typed it, and whoever says yes reads its last four.
  v_salary boolean := coalesce(p_snap ->> 'kind' = 'claim' AND (p_snap ->> 'payToSalary')::boolean, false);
  -- A colleague's stays out of the reach of whoever picked them, here too.
  v_kept   boolean := coalesce(p_mine AND NOT p_bank AND v_salary AND (p_snap ->> 'payeeStaffId')::uuid IS DISTINCT FROM p_staff, false);
BEGIN
  RETURN (p_snap - 'payeeStaffId') || jsonb_build_object(
    'payeeBank', CASE WHEN v_kept THEN NULL ELSE p_snap ->> 'payeeBank' END,
    'payeeAccount', CASE WHEN v_kept THEN NULL ELSE public.payment_request_account(p_snap ->> 'payeeAccount', p_mine OR p_bank OR (p_decides AND NOT v_salary)) END,
    'attached', CASE WHEN p_mkt OR p_mine THEN p_snap -> 'attached' END,
    'unattached', (p_mkt OR p_mine) AND coalesce((p_snap ->> 'unattached')::boolean, false));
END
$fn$;

-- May it be edited, on the version its window read? Asked under its row's lock; if not, why — in words.
CREATE OR REPLACE FUNCTION public.payment_request_edit_may(p_request uuid, p_seen timestamptz)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  r     public.payment_requests%ROWTYPE;
  v_inv text;
BEGIN
  SELECT * INTO r FROM public.payment_requests WHERE id = p_request;
  IF r.pv_id IS NOT NULL OR r.status IS NULL OR r.status NOT IN ('pending_approval', 'with_finance', 'rejected') THEN
    RAISE EXCEPTION 'Finance has made its payment voucher — it can no longer be changed.' USING ERRCODE = '22023';
  END IF;
  -- Somebody was faster: theirs stands, and whoever edits is told whose it was.
  IF r.status = 'rejected' THEN
    RAISE EXCEPTION '% sent it back meanwhile.', CASE WHEN r.rejected_stage = 'finance' THEN 'Finance' ELSE coalesce((
      SELECT nullif(btrim(u.name), '') FROM public.users u WHERE u.id = r.rejected_by), 'The approver') END USING ERRCODE = 'PT409';
  END IF;
  IF r.updated_at IS DISTINCT FROM p_seen THEN
    IF r.approved_at IS NOT NULL AND r.approved_at = r.updated_at THEN
      RAISE EXCEPTION '% approved it meanwhile.', coalesce((SELECT nullif(btrim(u.name), '') FROM public.users u WHERE u.id = r.approved_by), 'The approver')
        USING ERRCODE = 'PT409';
    END IF;
    RAISE EXCEPTION 'It was changed somewhere else since you opened it.' USING ERRCODE = 'PT409';
  END IF;
  -- Its shares are written afresh: one that is billed back already would lose its invoice.
  SELECT i.invoice_no INTO v_inv FROM public.payment_request_shares x JOIN public.invoices i ON i.id = x.invoice_id
   WHERE x.request_id = p_request AND i.status <> 'voided' ORDER BY x.sort LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION 'A share of it is billed back already (%) — ask Finance to void that first.', coalesce(v_inv, 'an invoice') USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.payment_request_edits e WHERE e.edited_by = r.requester_id AND e.edited_at > now() - interval '1 day') >= 50 THEN
    RAISE EXCEPTION 'That is 50 edits in a day — send the rest tomorrow.' USING ERRCODE = '54000';
  END IF;
END
$fn$;

-- What a request that was sent back was when it came back: kept the first time it is written on since, before anything is — its files
-- with it, which are nobody's to throw away from then on. Whoever had approved it said yes to that.
CREATE OR REPLACE FUNCTION public.payment_request_before(p_request uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_was jsonb;
BEGIN
  SELECT e.was INTO v_was FROM public.payment_request_edits e WHERE e.request_id = p_request AND e.became IS NULL;
  IF NOT FOUND THEN
    v_was := public.payment_request_snap(p_request);
    INSERT INTO public.payment_request_edits (id, request_id, edited_by, edited_name, from_status, approved_by, approved_at, was, paths)
    SELECT gen_random_uuid(), r.id, r.requester_id, left(coalesce(nullif(btrim(r.requester_name), ''), 'Whoever sent it'), 200), 'rejected', r.approved_by, r.approved_at, v_was,
           ARRAY(SELECT f.value ->> 'path' FROM jsonb_array_elements(v_was -> 'files') f)
      FROM public.payment_requests r WHERE r.id = p_request;
  END IF;
  RETURN v_was;
END
$fn$;

-- Which of these are not on the version that was read, named in a sentence; NULL when every one is. No version said at all: only
-- those that were edited — an amount, an account may be another one than the page in front of somebody shows.
CREATE OR REPLACE FUNCTION public.payment_request_unread(p_ids uuid[], p_seen jsonb)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_names text[];
BEGIN
  SELECT array_agg(coalesce(nullif(left(r.description, 60), ''), 'A request') || coalesce(' (' || r.request_no || ')', '') ORDER BY r.submitted_at, r.id) INTO v_names
    FROM public.payment_requests r
   WHERE r.id = ANY (p_ids)
     AND CASE WHEN p_seen IS NULL THEN EXISTS (SELECT 1 FROM public.payment_request_edits e WHERE e.request_id = r.id AND e.became IS NOT NULL)
              ELSE r.updated_at IS DISTINCT FROM (p_seen ->> r.id::text)::timestamptz END;
  RETURN CASE
    WHEN v_names IS NULL THEN NULL
    WHEN cardinality(ARRAY(SELECT DISTINCT unnest(p_ids))) = 1 THEN 'It was changed since you opened it. Please read it again.'
    WHEN cardinality(v_names) = 1 THEN v_names[1] || ' was changed since you opened it. Please read it again.'
    ELSE array_to_string(v_names[1:3], ', ') || CASE WHEN cardinality(v_names) > 3 THEN ' and ' || (cardinality(v_names) - 3) || ' more' ELSE '' END
         || ' were changed since you opened them. Please read them again.' END;
END
$fn$;

-- Which of these no longer wait for this one's yes, named in a sentence — but only what their own department sent.
CREATE OR REPLACE FUNCTION public.payment_request_not_waiting(p_ids uuid[], p_department uuid, p_user uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_names text[];
BEGIN
  SELECT array_agg(coalesce(nullif(left(r.description, 60), ''), 'A request') || coalesce(' (' || r.request_no || ')', '') ORDER BY r.submitted_at, r.id) INTO v_names
    FROM public.payment_requests r
   WHERE r.id = ANY (p_ids) AND r.department_id = p_department AND r.status <> 'draft' AND (r.status <> 'pending_approval' OR r.requester_id = p_user);
  RETURN CASE
    WHEN v_names IS NULL THEN 'A request is no longer waiting for your approval — reload and try again.'
    WHEN cardinality(v_names) = 1 THEN v_names[1] || ' is no longer waiting for your approval.'
    ELSE array_to_string(v_names[1:3], ', ') || CASE WHEN cardinality(v_names) > 3 THEN ' and ' || (cardinality(v_names) - 3) || ' more' ELSE '' END
         || ' are no longer waiting for your approval.' END;
END
$fn$;

-- Does a voucher pay what the requests it is made for say now: their sum, and whom they pay? NULL when it does — or where Finance
-- typed another sum or name over that very one (`p_instead`: what its window showed beside it). If not, in a sentence.
CREATE OR REPLACE FUNCTION public.payment_requests_pv_otherwise(p_ids uuid[], p_pv uuid, p_instead jsonb)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_total numeric;
  v_names text[];
  v_payee text;
  v       record;
BEGIN
  -- A claim made before it could name anybody pays whoever sent it.
  SELECT sum(x.total), array_agg(DISTINCT lower(btrim(x.payee))), min(btrim(x.payee)) INTO v_total, v_names, v_payee
    FROM (SELECT r.total, coalesce(r.payee_name, CASE WHEN r.kind = 'claim' THEN r.requester_name END, '') AS payee
            FROM public.payment_requests r WHERE r.id = ANY (p_ids)) x;
  IF cardinality(v_names) <> 1 THEN
    RETURN 'One voucher pays one payee into one account — these requests pay different ones.';
  END IF;
  SELECT pv.amount, coalesce(btrim(pv.payee_name), '') AS payee INTO v FROM public.payment_vouchers pv WHERE pv.id = p_pv;
  IF v.amount = v_total AND lower(v.payee) = v_names[1] THEN
    RETURN NULL;
  END IF;
  IF jsonb_typeof(p_instead) = 'object' AND lower(btrim(p_instead ->> 'payee')) = v_names[1]
     AND (CASE WHEN p_instead ->> 'total' ~ '^\d{1,13}(\.\d{1,2})?$' THEN (p_instead ->> 'total')::numeric = v_total ELSE false END) THEN
    RETURN NULL;
  END IF;
  RETURN 'The PV pays RM ' || to_char(coalesce(v.amount, 0), 'FM999,999,999,990.00') || ' to ' || coalesce(nullif(v.payee, ''), 'nobody')
         || '. RM ' || to_char(v_total, 'FM999,999,999,990.00') || ' to ' || coalesce(nullif(v_payee, ''), 'nobody') || ' is asked for.';
END
$fn$;

REVOKE ALL ON FUNCTION public.payment_request_snap(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_asks(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_snap_read(jsonb, boolean, boolean, boolean, boolean, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_edit_may(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_before(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_unread(uuid[], jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_request_not_waiting(uuid[], uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_requests_pv_otherwise(uuid[], uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_request_snap(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_asks(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_snap_read(jsonb, boolean, boolean, boolean, boolean, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_edit_may(uuid, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_before(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_unread(uuid[], jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_request_not_waiting(uuid[], uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_requests_pv_otherwise(uuid[], uuid, jsonb) TO service_role;

-- ── Edited ──────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$  v_key       uuid;
  v_way       text;
  v_for       uuid;$q$,
$q$  v_key       uuid;
  v_way       text;
  v_for       uuid;
  -- An edit of one that was sent (2026-12-27): its own id, and all of the request before and since.
  v_edit      uuid := CASE WHEN coalesce(p_submit, false) AND nullif(p_data ->> 'seen', '') IS NOT NULL
                            AND (p_data ->> 'edit') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN (p_data ->> 'edit')::uuid END;
  v_was       jsonb;
  v_now       jsonb;
  -- …or one that was sent back: what it was when it came back.
  v_sent      jsonb;$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$      IF r.status NOT IN ('draft', 'rejected') THEN
        RETURN (public.payment_requests_json(ARRAY[v_key]) -> 0) || jsonb_build_object('already', true);
      END IF;
      v_id := v_key;
    END IF;
  END IF;$q$,
$q$      IF v_edit IS NOT NULL AND r.status <> 'cancelled' THEN
        -- An edit says so itself, and on which version (2026-12-27). Pressed again after its answer was lost: it went in, once.
        IF EXISTS (SELECT 1 FROM public.payment_request_edits e WHERE e.id = v_edit AND e.request_id = v_key) THEN
          RETURN (public.payment_requests_json(ARRAY[v_key]) -> 0) || jsonb_build_object('already', true);
        END IF;
        PERFORM public.payment_request_edit_may(v_key, (p_data ->> 'seen')::timestamptz);
        v_was := public.payment_request_snap(v_key);
      ELSIF r.status NOT IN ('draft', 'rejected') THEN
        RETURN (public.payment_requests_json(ARRAY[v_key]) -> 0) || jsonb_build_object('already', true);
      END IF;
      v_id := v_key;
    END IF;
  END IF;
  IF v_edit IS NOT NULL AND v_was IS NULL THEN
    RAISE EXCEPTION 'Request not found.' USING ERRCODE = '42501';
  END IF;$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$    IF r.status NOT IN ('draft', 'rejected') THEN
      RAISE EXCEPTION 'This request is with Finance — it can no longer be changed. Cancel it to send another.' USING ERRCODE = '22023';$q$,
$q$    IF v_was IS NULL AND r.status NOT IN ('draft', 'rejected') THEN
      RAISE EXCEPTION 'This request is with Finance — it can no longer be changed. Cancel it to send another.' USING ERRCODE = '22023';$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$      RAISE EXCEPTION 'It was changed somewhere else since you opened it.' USING ERRCODE = 'PT409';
    END IF;
  END IF;$q$,
$q$      RAISE EXCEPTION 'It was changed somewhere else since you opened it.' USING ERRCODE = 'PT409';
    END IF;
    -- Sent back (2026-12-27): what it was is kept before anything is written over it.
    IF r.status = 'rejected' THEN
      v_sent := public.payment_request_before(v_id);
    END IF;
  END IF;$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$by_headcount = v_hc, hc_source = NULL, status = 'draft', updated_at = now()$q$,
$q$by_headcount = v_hc, hc_source = NULL, status = CASE WHEN v_was IS NULL THEN 'draft' ELSE status END, updated_at = now()$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$    IF v_n >= 30 THEN$q$,
$q$    IF v_was IS NULL AND v_n >= 30 THEN$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$           submitted_at = now(),$q$,
$q$           submitted_at = CASE WHEN v_was IS NULL THEN now() ELSE submitted_at END,$q$);

SELECT pg_temp.swap_check('public.payment_request_save(uuid, jsonb, boolean)',
$q$    IF cardinality(v_reviewers) > 0 THEN
      PERFORM public.payment_request_tell(v_reviewers,
        CASE WHEN v_kind = 'claim' THEN 'A claim to approve — ' ELSE 'A payment to approve — ' END || m.staff_name,
        'RM ' || to_char(v_total, 'FM999,999,990.00') || ' · ' || coalesce(nullif(v_desc, ''), 'no description'), v_id);
    END IF;$q$,
$q$    IF v_was IS NOT NULL THEN
      -- What it was and what it is, kept with whose yes it undid: shown to whoever reads it, for good.
      v_now := public.payment_request_snap(v_id);
      IF public.payment_request_asks(v_now) = public.payment_request_asks(v_was) THEN
        RAISE EXCEPTION 'Nothing was changed.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.payment_request_edits (id, request_id, edited_by, edited_name, from_status, approved_by, approved_at, was, became, paths)
      VALUES (v_edit, v_id, v_me, m.staff_name, r.status, r.approved_by, r.approved_at, v_was, v_now,
              ARRAY(SELECT DISTINCT f.value ->> 'path' FROM jsonb_array_elements((v_was -> 'files') || (v_now -> 'files')) f));
    ELSIF v_sent IS NOT NULL THEN
      -- It goes again. As it was, it was never edited; as anything else, that is an edit of what was sent.
      v_now := public.payment_request_snap(v_id);
      IF public.payment_request_asks(v_now) = public.payment_request_asks(v_sent) THEN
        DELETE FROM public.payment_request_edits e WHERE e.request_id = v_id AND e.became IS NULL;
        v_sent := NULL;
      ELSE
        UPDATE public.payment_request_edits e
           SET became = v_now, edited_by = v_me, edited_name = m.staff_name, edited_at = now(),
               paths = ARRAY(SELECT DISTINCT f.value ->> 'path' FROM jsonb_array_elements((v_sent -> 'files') || (v_now -> 'files')) f)
         WHERE e.request_id = v_id AND e.became IS NULL;
      END IF;
    END IF;
    IF coalesce(v_was, v_sent) IS NOT NULL THEN
      INSERT INTO public.access_log (user_id, resource_type, resource_id, action, metadata)
      VALUES (v_me, 'payment_request', v_id::text, 'edit', jsonb_build_object('request', r.request_no, 'amount', v_total, 'was', (coalesce(v_was, v_sent) ->> 'total')::numeric));
    END IF;
    IF cardinality(v_reviewers) > 0 THEN
      PERFORM public.payment_request_tell(v_reviewers,
        CASE WHEN v_kind = 'claim' THEN 'A claim ' ELSE 'A payment ' END
          || CASE WHEN coalesce(v_was, v_sent) IS NULL THEN 'to approve — ' WHEN r.approved_at IS NOT NULL THEN 'to approve again, edited — '
                  WHEN r.status = 'pending_approval' THEN 'was edited — ' ELSE 'to approve, edited — ' END || m.staff_name,
        CASE WHEN (coalesce(v_was, v_sent) ->> 'total')::numeric <> v_total THEN 'RM ' || to_char((coalesce(v_was, v_sent) ->> 'total')::numeric, 'FM999,999,990.00') || ' → ' ELSE '' END
          || 'RM ' || to_char(v_total, 'FM999,999,990.00') || ' · ' || coalesce(nullif(v_desc, ''), 'no description'), v_id);
    END IF;$q$);

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$  v_bank boolean := coalesce(public.sees_sensitive('bank'), false);$q$,
$q$  v_bank boolean := coalesce(public.sees_sensitive('bank'), false);
  -- Whoever says yes for their department reads the whole account of what went to them for it (2026-12-27, the user: "看到整个号码
  -- 比较好"), to hold it against the paper. A salary account is on no paper: nobody typed it, and it stays its last four.
  v_dept uuid := CASE WHEN coalesce(public.has_any_action(ARRAY['claims.approve:dept']), false) THEN (SELECT x.department_id FROM public.payment_request_me(v_me) x) END;$q$);

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$ELSE public.payment_request_account(r.payee_account_no, r.requester_id = v_me OR v_bank) END,$q$,
$q$ELSE public.payment_request_account(r.payee_account_no, r.requester_id = v_me OR v_bank OR coalesce(r.needs_approval AND r.department_id = v_dept AND NOT (r.kind = 'claim' AND r.pay_to_salary), false)) END,$q$);

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$AND x.submitted_at < r.submitted_at AND x.id <> r.id$q$,
$q$AND x.submitted_at < greatest(r.submitted_at, (SELECT max(e.edited_at) FROM public.payment_request_edits e WHERE e.request_id = r.id AND e.became IS NOT NULL)) AND x.id <> r.id$q$);

SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])',
$q$             'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'description', i.description, 'amount', i.amount)$q$,
$q$             -- Each edit after it was sent (2026-12-27), the first one first: who, when, the yes it undid, what it was and what it became.
             -- Two accounts whose last four are the same are still said to be two; and that it is attached to something else is said
             -- to whoever is not told what.
             'edits', coalesce((SELECT jsonb_agg(jsonb_build_object(
                                         'id', e.id, 'at', e.edited_at, 'byName', e.edited_name, 'approvedAt', e.approved_at,
                                         'approvedByName', (SELECT coalesce(nullif(btrim(u.name), ''), 'Their manager') FROM public.users u WHERE u.id = e.approved_by),
                                         'accountChanged', (e.was ->> 'payeeAccount') IS DISTINCT FROM (e.became ->> 'payeeAccount'),
                                         'attachedChanged', (e.was -> 'attached' ->> 'id') IS DISTINCT FROM (e.became -> 'attached' ->> 'id') OR (e.was -> 'unattached') IS DISTINCT FROM (e.became -> 'unattached'),
                                         -- One person still, whatever HR's list calls them now.
                                         'samePerson', coalesce((e.was ->> 'payeeStaffId') = (e.became ->> 'payeeStaffId'), false),
                                         'was', public.payment_request_snap_read(e.was, r.requester_id = v_me, v_bank, coalesce(r.needs_approval AND r.department_id = v_dept, false), v_mkt, r.staff_id),
                                         'now', public.payment_request_snap_read(e.became, r.requester_id = v_me, v_bank, coalesce(r.needs_approval AND r.department_id = v_dept, false), v_mkt, r.staff_id))
                                         ORDER BY e.edited_at, e.id)
                                  FROM public.payment_request_edits e WHERE e.request_id = r.id AND e.became IS NOT NULL), '[]'::jsonb),
             'items', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'description', i.description, 'amount', i.amount)$q$);

-- ── Decided: each on the version that was read, all or none, and what is refused by its name ────────────────────────

SELECT pg_temp.swap_check('public.payment_request_approve(uuid[], jsonb)',
$q$    RAISE EXCEPTION 'A request is no longer waiting for your approval — reload and try again.';$q$,
$q$    RAISE EXCEPTION '%', public.payment_request_not_waiting(p_ids, v_dept, v_me);$q$);

SELECT pg_temp.swap_check('public.payment_request_approve(uuid[], jsonb)',
$q$  IF p_seen IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.payment_requests r
        WHERE r.id = ANY (p_ids) AND r.updated_at IS DISTINCT FROM (p_seen ->> r.id::text)::timestamptz) THEN
    RAISE EXCEPTION 'It was changed since you opened it. Please read it again.' USING ERRCODE = 'PT409';
  END IF;$q$,
$q$  -- And one that was edited is approved by nobody who does not say which version they read.
  IF public.payment_request_unread(p_ids, p_seen) IS NOT NULL THEN
    RAISE EXCEPTION '%', public.payment_request_unread(p_ids, p_seen) USING ERRCODE = 'PT409';
  END IF;$q$);

-- The versions come last, with a default: whoever does not say them is answered as before.
DO $do$
DECLARE
  v_sig regprocedure := to_regprocedure('public.payment_request_send_back(uuid[], text)');
  v_def text;
BEGIN
  IF v_sig IS NULL THEN
    RETURN;  -- it has them already
  END IF;
  v_def := replace(pg_get_functiondef(v_sig), 'payment_request_send_back(p_ids uuid[], p_reason text)', 'payment_request_send_back(p_ids uuid[], p_reason text, p_seen jsonb DEFAULT NULL::jsonb)');
  IF position('p_seen jsonb DEFAULT NULL::jsonb' IN v_def) = 0 THEN
    RAISE EXCEPTION '% is not written as expected', v_sig;
  END IF;
  DROP FUNCTION public.payment_request_send_back(uuid[], text);
  EXECUTE v_def;
END
$do$;
REVOKE ALL ON FUNCTION public.payment_request_send_back(uuid[], text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_request_send_back(uuid[], text, jsonb) TO authenticated, service_role;

SELECT pg_temp.swap_check('public.payment_request_send_back(uuid[], text, jsonb)',
$q$    RAISE EXCEPTION 'A request is no longer waiting for your approval — reload and try again.';
  END IF;$q$,
$q$    RAISE EXCEPTION '%', public.payment_request_not_waiting(p_ids, v_dept, v_me);
  END IF;
  -- On the version that was read (2026-12-27), as a yes: what is to be fixed may be fixed already.
  IF public.payment_request_unread(p_ids, p_seen) IS NOT NULL THEN
    RAISE EXCEPTION '%', public.payment_request_unread(p_ids, p_seen) USING ERRCODE = 'PT409';
  END IF;$q$);

-- ── Paid: Finance's voucher takes what Finance read ─────────────────────────────────────────────────────────────────

DO $do$
DECLARE
  v_sig regprocedure := to_regprocedure('public.payment_requests_attach_pv(uuid[], uuid, jsonb)');
  v_def text;
BEGIN
  IF v_sig IS NULL THEN
    RETURN;  -- it has them already
  END IF;
  v_def := replace(pg_get_functiondef(v_sig), 'payment_requests_attach_pv(p_ids uuid[], p_pv uuid, p_bill jsonb)', 'payment_requests_attach_pv(p_ids uuid[], p_pv uuid, p_bill jsonb, p_seen jsonb DEFAULT NULL::jsonb, p_instead jsonb DEFAULT NULL::jsonb)');
  IF position('p_instead jsonb DEFAULT NULL::jsonb' IN v_def) = 0 THEN
    RAISE EXCEPTION '% is not written as expected', v_sig;
  END IF;
  DROP FUNCTION public.payment_requests_attach_pv(uuid[], uuid, jsonb);
  EXECUTE v_def;
END
$do$;
REVOKE ALL ON FUNCTION public.payment_requests_attach_pv(uuid[], uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_requests_attach_pv(uuid[], uuid, jsonb, jsonb, jsonb) TO authenticated, service_role;

SELECT pg_temp.swap_check('public.payment_requests_attach_pv(uuid[], uuid, jsonb, jsonb, jsonb)',
$q$    RAISE EXCEPTION 'A request is no longer waiting for Finance — reload and try again.';
  END IF;$q$,
$q$    RAISE EXCEPTION 'A request is no longer waiting for Finance — reload and try again.';
  END IF;
  -- The voucher was filled in from what the window read (2026-12-27): one edited since is another amount, or another account.
  IF public.payment_request_unread(p_ids, p_seen) IS NOT NULL THEN
    RAISE EXCEPTION '%', public.payment_request_unread(p_ids, p_seen) USING ERRCODE = 'PT409';
  END IF;
  -- One payee into one account, as payment_requests_for_pv has it for the window: the voucher carries one account alone.
  IF (SELECT count(DISTINCT (lower(btrim(coalesce(r.payee_name, ''))), coalesce(r.payee_account_no, '')))
        FROM public.payment_requests r WHERE r.id = ANY (p_ids)) > 1 THEN
    RAISE EXCEPTION 'One voucher pays one payee into one account — these requests pay different ones.' USING ERRCODE = 'PT409';
  END IF;
  -- And the voucher itself is held against them: a window may say that it read what it was not filled in from.
  IF p_seen IS NOT NULL AND public.payment_requests_pv_otherwise(p_ids, p_pv, p_instead) IS NOT NULL THEN
    RAISE EXCEPTION '%', public.payment_requests_pv_otherwise(p_ids, p_pv, p_instead) USING ERRCODE = 'PT409';
  END IF;$q$);

-- Finance's no, on what Finance read.
DO $do$
DECLARE
  v_sig regprocedure := to_regprocedure('public.payment_request_reject(uuid, text)');
  v_def text;
BEGIN
  IF v_sig IS NULL THEN
    RETURN;  -- it has it already
  END IF;
  v_def := replace(pg_get_functiondef(v_sig), 'payment_request_reject(p_request uuid, p_reason text)', 'payment_request_reject(p_request uuid, p_reason text, p_seen jsonb DEFAULT NULL::jsonb)');
  IF position('p_seen jsonb DEFAULT NULL::jsonb' IN v_def) = 0 THEN
    RAISE EXCEPTION '% is not written as expected', v_sig;
  END IF;
  DROP FUNCTION public.payment_request_reject(uuid, text);
  EXECUTE v_def;
END
$do$;
REVOKE ALL ON FUNCTION public.payment_request_reject(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_request_reject(uuid, text, jsonb) TO authenticated, service_role;

SELECT pg_temp.swap_check('public.payment_request_reject(uuid, text, jsonb)',
$q$    RAISE EXCEPTION 'This request is not waiting for Finance';
  END IF;$q$,
$q$    RAISE EXCEPTION 'This request is not waiting for Finance';
  END IF;
  -- On the version that was read (2026-12-27), as the approver's: what is to be put right may be right already.
  IF public.payment_request_unread(ARRAY[p_request], p_seen) IS NOT NULL THEN
    RAISE EXCEPTION '%', public.payment_request_unread(ARRAY[p_request], p_seen) USING ERRCODE = 'PT409';
  END IF;$q$);

-- Made again, both still ask their page first (tab-write-guards.test.ts reads these lines; here each is checked against its body).
CREATE OR REPLACE FUNCTION pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[])
RETURNS void
LANGUAGE plpgsql AS $g$
DECLARE
  v_line text := format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages,
    array_to_string(ARRAY(SELECT quote_literal(w) FROM unnest(p_wants) w), ', '));
BEGIN
  IF position(v_line IN (SELECT prosrc FROM pg_proc WHERE oid = p_sig::regprocedure)) = 0 THEN
    RAISE EXCEPTION '% does not ask its page: % is not in its body', p_sig, v_line;
  END IF;
END
$g$;

SELECT pg_temp.tab_guard('public.payment_requests_attach_pv(uuid[], uuid, jsonb, jsonb, jsonb)',
  $$ARRAY['/payments/requests']$$, ARRAY['treasury.create']);
SELECT pg_temp.tab_guard('public.payment_request_reject(uuid, text, jsonb)',
  $$ARRAY['/payments/requests']$$, ARRAY['treasury.void', 'treasury.approve']);

-- ── A file an edit took off ─────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.payment_request_object_readable(text)',
$q$     AND EXISTS (SELECT 1 FROM public.payment_request_files f JOIN public.payment_requests r ON r.id = f.request_id
                  WHERE f.path = p_name AND r.status NOT IN ('draft', 'cancelled')
                    AND r.department_id = (SELECT m.department_id FROM public.payment_request_me(v_me) m)) THEN$q$,
$q$     AND EXISTS (SELECT 1 FROM public.payment_requests r
                  WHERE (r.id IN (SELECT f.request_id FROM public.payment_request_files f WHERE f.path = p_name)
                         -- …or one it had before it was edited (2026-12-27).
                         OR r.id IN (SELECT e.request_id FROM public.payment_request_edits e WHERE e.paths @> ARRAY[p_name]))
                    AND r.status NOT IN ('draft', 'cancelled')
                    AND r.department_id = (SELECT m.department_id FROM public.payment_request_me(v_me) m)) THEN$q$);

SELECT pg_temp.swap_check('public.payment_request_object_readable(text)',
$q$  RETURN EXISTS (SELECT 1 FROM public.payment_request_files f JOIN public.payment_requests r ON r.id = f.request_id
                  WHERE f.path = p_name AND r.status NOT IN ('draft', 'cancelled'))$q$,
$q$  RETURN EXISTS (SELECT 1 FROM public.payment_requests r
                  WHERE (r.id IN (SELECT f.request_id FROM public.payment_request_files f WHERE f.path = p_name)
                         OR r.id IN (SELECT e.request_id FROM public.payment_request_edits e WHERE e.paths @> ARRAY[p_name]))
                    AND r.status NOT IN ('draft', 'cancelled'))$q$);

SELECT pg_temp.swap_check('public.payment_request_object_removable(text)',
$q$     AND NOT EXISTS (SELECT 1 FROM public.payment_request_files f WHERE f.path = p_name);$q$,
$q$     AND NOT EXISTS (SELECT 1 FROM public.payment_request_files f WHERE f.path = p_name)
     AND NOT EXISTS (SELECT 1 FROM public.payment_request_edits e WHERE e.paths @> ARRAY[p_name]);$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
