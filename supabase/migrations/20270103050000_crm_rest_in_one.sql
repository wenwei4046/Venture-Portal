-- THE CRM IS OPENED IN ONE QUESTION, NOT TWENTY-NINE (2027-01-02, PR 8 of the database's lightening). No answer changes.
--
-- A CRM screen reads everything but its chats (the people, the calendar, the lists, the settings) as it is opened, every ten
-- minutes, and whenever any of it changed. Those were 29 requests leaving in one moment, each after a connection of its own: on
-- Tue 29 Dec 172 times, 4,942 requests, and 1,410 s spent on them, an eighth of the whole day's. Each waited a quarter of a
-- second for what takes some 5 ms alone. Here they are one function, one after the other on one connection: 150 ms for all.
--
-- It runs as whoever calls it (SECURITY INVOKER): every table's own row policies answer as they answered the 29, and every
-- function it calls asks what it asked. The columns, the order, the limits and the days are what the app asked for, moved here
-- (crm-actions.ts › readRest). One thing is better: a list longer than 1,000 rows is no longer cut there without a word.
--
-- crm_pulse() watches the tables named here; src/lib/member/crm-sync.test.ts fails for one it does not watch.
-- To undo: revert the app's commit; the function may stay.

CREATE OR REPLACE FUNCTION public.crm_rest()
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN json_build_object(
    'people', public.crm_people(),
    -- What they may do (mig 20261010030000): the screens follow it.
    'can', public.crm_my_can(),
    'visits', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, contact_id, showroom, start_at, minutes, state, outcome, reminded_at, kind, meeting_link, place, remarks, type_id, answers,
             key_out_path, key_out_at, key_out_by, key_back_path, key_back_at, key_back_by, won_quote_path, won_quote_name, won_slip_path, won_slip_name
        FROM public.crm_appointments) x),
    'rooms', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, name, active, sort_order, address, slots, cap, weekly, blocks, photo_path, map_google, map_waze, remarks, deleted_at, key_handover, sub_department_id
        FROM public.crm_showrooms) x),
    -- Showrooms' drafts (mig 20261103100000): CRM · Manage only, [] for anybody else.
    'roomDrafts', public.crm_showroom_drafts_read(),
    'prefs', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT contact_id, pinned, muted, hidden, blocked, pinned_message_id, marked_unread FROM public.crm_contact_prefs) x),
    'hides', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT message_id FROM public.crm_message_hides) x),
    -- One's own starred messages (mig 20261014060000).
    'stars', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT message_id FROM public.crm_message_stars) x),
    'labels', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT id, name, color, sort_order FROM public.crm_labels) x),
    'contactLabels', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT label_id, contact_id FROM public.crm_contact_labels) x),
    'quickReplies', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT id, shortcut, message, sort_order FROM public.crm_quick_replies) x),
    'autoReplies', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT staff_id, settings FROM public.crm_auto_replies) x),
    'invites', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, kind, contact_id, contact_name, from_staff, to_staff, state, created_at, decided_at FROM public.crm_invites ORDER BY created_at DESC LIMIT 200) x),
    'shares', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT contact_id, staff_id, invited_by, joined_at FROM public.crm_contact_shares) x),
    -- One's own: notifications seen, read and deleted, the composer's recent emoji (mig 20261014251500), the screen choices (mig 20261110120000).
    'staffPrefs', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT notifs_seen_at, notif_read, notif_deleted, recent_emoji, ui_prefs FROM public.crm_staff_prefs) x),
    -- Locked out of the dealing for now (mig 20261022130000); let act on their people in Up next (mig 20261108120000).
    'staff', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT staff_id, locked, up_next FROM public.crm_staff WHERE locked OR up_next) x),
    'adRules', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT ad_source_id, ad_label, mode, team_split, people_mode, people, started_at, team_modes, together FROM public.crm_ad_assign) x),
    -- Ads' names (mig 20261016120000).
    'adNames', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT ad_source_id, name, source, meta_status, status_at, added_at, starts_at, ends_at, page_id, page_name, hidden_at FROM public.crm_ad_names) x),
    'ftRules', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT tl_id, mode, days, vals FROM public.crm_fulltime_rules) x),
    -- Every template for the Control panel; Approved + On for everybody else (the row policy decides).
    'templates', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, name, channel, body, status, is_on, meta_name, language, reject_reason, category, source, parts, header_path, header_name, sub_department_id, group_ids
        FROM public.crm_templates ORDER BY created_at) x),
    -- …each with its sub-department (mig 20261124210000).
    'forms', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT id, name, sections, sort_order, kind, sub_department_id FROM public.crm_forms) x),
    'notes', (SELECT coalesce(json_agg(x), '[]') FROM (SELECT id, contact_id, body, author, created_at FROM public.crm_notes ORDER BY created_at DESC, id) x),
    -- Members' leave (mig 20261029220000): the last 400 days and ahead.
    'leaves', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, staff_id, starts_on, ends_on, note, from_at, to_at, reason FROM public.crm_staff_leave
       WHERE ends_on >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 400 ORDER BY starts_on) x),
    -- A partner's bookings through its link (mig 20261029190000), the last two months and ahead: on the calendar.
    'partnerBookings', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, ref, partner, showroom, start_at, minutes, state, booker_name, booker_phone, customer_name, customer_phone, info, remarks, booker_note, created_at
        FROM public.crm_partner_bookings WHERE start_at >= now() - interval '62 days' ORDER BY start_at, id) x),
    -- The partners' links with their codes, CRM · Manage only ([] for anybody else).
    'partnerLinks', public.crm_partner_links_read(),
    -- Settings › General (mig 20261018100000) and the appointment types (mig 20261025040000).
    'settings', public.crm_settings_read(),
    'apptTypes', public.crm_appt_types_read(),
    -- Up next's actions, for the Audit log (mig 20261108120000; the row policy gives them to whoever sees everybody's CRM).
    'upNextEvents', (SELECT coalesce(json_agg(x), '[]') FROM (
      SELECT id, at, actor, data FROM public.crm_events WHERE kind = 'up_next' ORDER BY at DESC LIMIT 500) x),
    -- The Conts ERP's sales orders: what every sales figure adds up (mig 20261226060000).
    'orders', public.crm_sales_orders());
END
$function$;

REVOKE ALL ON FUNCTION public.crm_rest() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crm_rest() TO authenticated, service_role;
