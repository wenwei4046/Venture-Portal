-- Lead View › Follow-up (mig 20261223040000): its two tables on the audit register. The setting is recorded; what went to
-- whom is not — it is its own record, and each send has a line on the customer's timeline.
drop trigger if exists audit_lead_follow_up on public.lead_follow_up;
SELECT public.audit_register('lead_follow_up', 'Lead View follow-up', 'Member services', '{leads}', 'all', p_keys => '{brand_id}', p_labels => '{brand_id}');
SELECT public.audit_register('lead_follow_ups', 'Lead View follow-ups sent', 'Member services', '{}', 'none',
  p_reason => 'Written by the scheduler for each follow-up it sends; the customer''s timeline shows it.');
