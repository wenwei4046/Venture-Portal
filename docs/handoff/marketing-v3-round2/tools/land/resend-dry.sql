BEGIN;
INSERT INTO scm.venture_portal_outbox (doc_no, op)
SELECT so.doc_no, 'RECONCILE' FROM scm.mfg_sales_orders so WHERE so.doc_no IN ('HC-SO-2612-041', 'HC-SO-013312')
ON CONFLICT (doc_no) WHERE status = 'pending' DO NOTHING;
SELECT doc_no, op, status FROM scm.venture_portal_outbox WHERE doc_no IN ('HC-SO-2612-041', 'HC-SO-013312') AND created_at > now() - interval '1 minute';
ROLLBACK;
