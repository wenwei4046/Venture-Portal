-- Billing Allocator: which pool an allocation's recovery goes back to (2026-12-02 — the user: "要给 Billing
-- Allocator 加'选 pool'的功能" → "好，加"). NULL = Venture pool, as every allocation billed before; a department
-- with a pool of its own (segment_key set) = its pool. Generate tags that allocation's invoice lines with the
-- department's segment, so issue, receipt and P&L follow the department the money went out of.
ALTER TABLE alloc_txns
  ADD COLUMN IF NOT EXISTS pool_department_id UUID REFERENCES departments(id);
COMMENT ON COLUMN alloc_txns.pool_department_id IS
  'Pool the recovery goes back to: NULL = Venture pool, else this department''s pool (its segment_key on the invoice lines).';
