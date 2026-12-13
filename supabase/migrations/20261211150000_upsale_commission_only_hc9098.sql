-- A change to a settled bill whose commission is the seller's alone (2026-12-11).
--
-- HC9098 (ERP HC-SO-009041): LUIS TEO's November 2025 bill, settled by hand then at RM 9,500; the ERP now says
-- RM 3,350, and the RM (6,150) was confirmed into November 2026. The run climbs the line Luis has TODAY, so it
-- took LAWRENCE's override on it too — but LAWRENCE did not override Luis when it was sold (the user: "当时
-- lawrence 没有 overriding 到他。所以照理来说不应扣 lawrence 钱"). Asked whether every change to a bill sold before
-- the portal's line (August 2026) should follow that rule, the user chose this one row only: "只改 HC9098".
--
-- comm_upsales.commission_only: the run pays the row as an old bill topped up (SalesOrder.commissionOnly) — the
-- seller's own rate on it and nothing else: no override for anybody above, no sales of theirs. Read by
-- loadCommissionInput; false for every other row.
--
-- Rollback: set commission_only false on the row, then remove the column.

ALTER TABLE public.comm_upsales
    ADD COLUMN IF NOT EXISTS commission_only boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.comm_upsales.commission_only IS
    'The change is the seller''s alone: paid at their own rate, nothing up the line (no override), none of their sales. Set by hand — HC9098, 2026-12-11.';

UPDATE public.comm_upsales
   SET commission_only = true
 WHERE id = '20509644-b0a0-4fa2-86de-e9eb3feb4793'
   AND erp_doc_no = 'HC-SO-009041'
   AND original_ref = 'HC9098';
