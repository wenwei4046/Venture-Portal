-- Marketing view › Analysis (2026-12-15, the user: "可以直接加进去吗？analysis"): the Sales & Marketing Report drawn
-- inside Marketing's view at /marketing/analysis, a manager tool opened by the Manager tools tab, as the Tracking
-- Dashboard is. Only the page's row in the tab registry: nothing else changes.
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/marketing/analysis', 'mkt.tracking')
ON CONFLICT DO NOTHING;
