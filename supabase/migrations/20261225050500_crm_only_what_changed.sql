-- 20261225050500_crm_only_what_changed.sql
-- The CRM's screens read everything they may see again every 5 seconds: every chat, 43 queries, 3.2 seconds of the
-- database a time. In the 28 hours to 2026-12-25 that was 63% of all the database did, and nearly every one of those reads
-- brought back what the screen already had. (The owner, 2026-12-25: "WhatsApp 那些怎么办？它那些聊天记录不是会越滚越多" — WhatsApp
-- keeps the old chats and is sent only the new message.)
--
-- So a screen asks ONE small question instead — has anything changed? (crm_pulse, about 10 ms) — and reads only what did:
-- the customers, messages and events written since it last looked (crm_*_since), and the rest of the CRM when a table of
-- it moved. Nothing is added to a table, and no row policy changes.
--
-- How a change is told: PostgreSQL stamps every version of a row with the transaction that wrote it (its system column
-- xmin). A table's count and the sum of those stamps move with every insert, update and delete, in whatever order
-- transactions commit; and the rows written since a look are those whose stamp is not below the oldest transaction still
-- running at that look (pg_snapshot_xmin). A change committed late is never missed; one may only be handed over twice.

-- ── Has anything changed? ─────────────────────────────────────────────────────────────────────────────────────────────
-- Counts and stamps only, over every row (its owner reads them): that a table moved, never what moved. What a reader then
-- reads answers under their own row policies, as before.
CREATE OR REPLACE FUNCTION public.crm_pulse()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_me uuid;
BEGIN
  IF NOT coalesce(public.crm_can('view', 'own'), false) THEN
    RAISE EXCEPTION 'The CRM is not part of your title''s permissions. Ask your administrator.' USING ERRCODE = '42501';
  END IF;
  v_me := public.crm_me();
  RETURN (SELECT jsonb_build_object(
    'me', auth.uid(),
    -- Every transaction below this one has ended: the next look asks for what was written from here on.
    'tx', pg_snapshot_xmin(pg_current_snapshot())::text::bigint,
    'at', now(),
    'contacts', (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contacts),
    'messages', (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_messages),
    'events',   (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_events),
    -- Everything else a screen shows, table by table; one's own marks and lists by one's own rows alone.
    'rest', concat_ws('|',
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_appointments),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_showrooms),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_showroom_drafts),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_templates),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_forms),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_notes),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_invites),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_shares),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_labels),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_auto_replies),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_ad_assign),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_ad_names),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_fulltime_rules),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_partner_links),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_partner_bookings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_leave),
      (SELECT count(*) FROM public.crm_events WHERE kind = 'up_next'),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_prefs WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_message_hides WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_message_stars WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_labels WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_quick_replies WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_prefs WHERE staff_id = v_me)),
    -- Who is who and who may see what: the charts, the titles, the permission cells. A move here may change which customers
    -- one sees though no customer changed. A login only stamps its users row (last seen), so of users what decides counts.
    'access', concat_ws('|',
      (SELECT concat_ws('.', count(*), sum(hashtextextended(concat_ws(',', id, role, is_active), 0))) FROM public.users),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.hr_staff_costs),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.titles),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_role_map),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_settings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_sub_settings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_hierarchy),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_schemes),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_sub_departments),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_sub_department_directors),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_templates),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_template_grants),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_key_actions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_cell_keys),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.role_default_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.title_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_permission_cells),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_crm_brands),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_sub_department_reach))));
END
$$;

-- ── What was written since a look ─────────────────────────────────────────────────────────────────────────────────────
-- SECURITY INVOKER: the reader's own row policies decide which of those rows come back.
CREATE OR REPLACE FUNCTION public.crm_contacts_since(p_tx bigint)
RETURNS SETOF public.crm_contacts
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$ SELECT c.* FROM public.crm_contacts c WHERE c.xmin::text::bigint >= p_tx $$;

CREATE OR REPLACE FUNCTION public.crm_messages_since(p_tx bigint)
RETURNS SETOF public.crm_messages
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$ SELECT m.* FROM public.crm_messages m WHERE m.xmin::text::bigint >= p_tx $$;

CREATE OR REPLACE FUNCTION public.crm_events_since(p_tx bigint)
RETURNS SETOF public.crm_events
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$ SELECT e.* FROM public.crm_events e WHERE e.xmin::text::bigint >= p_tx $$;

-- Which customers one sees now, as a count and a sum over their ids — a screen makes the same of the ones it holds
-- (lib/member/crm-sync.ts › seenOf), so a customer handed over to somebody else, or one come into view without a change of
-- their own, is noticed without listing them all.
CREATE OR REPLACE FUNCTION public.crm_contacts_seen()
RETURNS text
LANGUAGE sql STABLE SECURITY INVOKER
SET search_path = public
AS $$ SELECT count(*) || ':' || coalesce(sum(('x' || left(id::text, 8))::bit(32)::bigint), 0) FROM public.crm_contacts $$;

REVOKE ALL ON FUNCTION public.crm_pulse(), public.crm_contacts_since(bigint), public.crm_messages_since(bigint),
  public.crm_events_since(bigint), public.crm_contacts_seen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_pulse(), public.crm_contacts_since(bigint), public.crm_messages_since(bigint),
  public.crm_events_since(bigint), public.crm_contacts_seen() TO authenticated, service_role;

COMMENT ON FUNCTION public.crm_pulse() IS 'Has anything the CRM shows changed? Counts and row stamps per table, for whoever holds CRM · View (mig 20261225050500).';
COMMENT ON FUNCTION public.crm_contacts_since(bigint) IS 'Customers written since a crm_pulse, under the caller''s row policies (mig 20261225050500).';
COMMENT ON FUNCTION public.crm_messages_since(bigint) IS 'Messages written since a crm_pulse, under the caller''s row policies (mig 20261225050500).';
COMMENT ON FUNCTION public.crm_events_since(bigint) IS 'CRM events written since a crm_pulse, under the caller''s row policies (mig 20261225050500).';
COMMENT ON FUNCTION public.crm_contacts_seen() IS 'Which customers the caller sees, as a count and a sum over their ids (mig 20261225050500).';
