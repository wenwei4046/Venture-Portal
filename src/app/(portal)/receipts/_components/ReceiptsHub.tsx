import { requirePermission } from "@/lib/auth";
import { canDo } from "@/lib/permission-actions";
import { createClient } from "@/lib/supabase/server";
import { officeMonth, officeToday } from "@/lib/office-time";
import {
  loadHubLedger,
  type LedgerParams,
} from "../../payments/_lib/hub-ledger";
import ReceiptsHubClient from "./ReceiptsHubClient";
import Link from "next/link";
import { customerAdvances } from "@/lib/customer-advance";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatMoney } from "@/lib/utils";

// Receipt's hub (2026-10-14, the Finance revamp v2 — D09): Payments' hub read
// as receipts — the ledger's credit side, the cards All receipts … Received …
// Voided, the drawer a row opens (no full page: the README keeps a receipt's
// page as it is). *Create receipt* and *Loan repayment* open their dialogs.

export default async function ReceiptsHub({
  params,
}: {
  params: LedgerParams;
}) {
  const user = await requirePermission("treasury");
  const supabase = await createClient();
  const [ledger, advances] = await Promise.all([
    loadHubLedger(supabase, user, "credit", params),
    // Advances still to knock off (2026-12-22): who paid ahead, and how much is left.
    customerAdvances(supabase as unknown as SupabaseClient).catch(() => []),
  ]);
  return (
    <>
      {advances.length > 0 ? (
        <section
          className="mb-3 rounded-md border border-hairline bg-surface p-3 text-sm"
          aria-label="Advances to knock off"
        >
          <div className="mb-1 font-sans text-[11px] uppercase tracking-[0.05em] text-muted">
            Advances to knock off ·{" "}
            {formatMoney(advances.reduce((t, a) => t + a.left, 0))}
          </div>
          <ul className="grid gap-1">
            {advances.map((a) => (
              <li key={a.id} className="flex justify-between gap-3">
                <span>
                  {a.payer}{" "}
                  <Link
                    href={`/payments/${a.id}`}
                    className="text-accent font-mono text-xs"
                  >
                    {a.no ?? "receipt"}
                  </Link>
                </span>
                <span className="font-mono tabular">
                  {formatMoney(a.left)}
                  {a.used > 0 ? (
                    <span className="text-muted">
                      {" "}
                      of {formatMoney(a.amount)}
                    </span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <ReceiptsHubClient
        ledger={ledger}
        canCreate={canDo(user, "treasury", "create")}
        canSetDefault={user.role === "finance" || user.role === "principal"}
        canExport={canDo(user, "treasury", "export")}
        prefix={`HV-OR-${officeMonth().replace("-", "")}`}
        today={officeToday()}
      />
    </>
  );
}
