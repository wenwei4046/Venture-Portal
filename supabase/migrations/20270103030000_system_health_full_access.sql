-- ============================================================================
-- 20270103030000_system_health_full_access.sql
-- System Health opens to everybody with full access (2027-01-02 — the owner: "有 access full access 的人全部开"). Until now it was in
-- no template: "先只开给我" (20270103020000).
-- ============================================================================
--
-- 1. The two full-access templates hold System Health · View: "Ultimate full access", and "Full access · no view switching", which is
--    the same but for the view switcher. Their box goes with the cell, where a template's boxes are stored.
-- 2. The Principal's login with no title (principal@, shared) holds the key by its kind, as it holds every page of the Principal's.
-- Nobody else gains anything, nobody loses anything. No policy is touched. Running it twice changes nothing.

-- ── 1. The templates ────────────────────────────────────────────────────────

-- An editor left open on one saves over nothing it did not see. First, for it asks who does not hold the cell yet.
UPDATE public.permission_templates t SET version = t.version + 1, updated_at = now()
 WHERE t.key IN ('ultimate', 'full')
   AND NOT EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = t.id AND g.function_key = 'system_health' AND g.action = 'view');

INSERT INTO public.permission_template_grants (template_id, function_key, action, scope)
SELECT t.id, 'system_health', 'view', 'all'
  FROM public.permission_templates t
 WHERE t.key IN ('ultimate', 'full')
ON CONFLICT (template_id, function_key, action) DO NOTHING;

-- A template whose boxes are stored keeps a tab open only where it is ticked.
INSERT INTO public.permission_template_tabs (template_id, tab_id, action)
SELECT t.id, 'pri.system_health', 'view'
  FROM public.permission_templates t
 WHERE t.key IN ('ultimate', 'full')
   AND EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id)
ON CONFLICT (template_id, tab_id, action) DO NOTHING;

-- ── 2. The Principal's login ────────────────────────────────────────────────

INSERT INTO public.role_default_permissions (role, permission_key) VALUES ('principal', 'system_health')
ON CONFLICT (role, permission_key) DO NOTHING;
