import type { CSSProperties } from "react";
import { contsOrderUrl } from "@/lib/conts/order-link";

/** An ERP sales order's number: pressed, that order opens in The Conts ERP, in a tab of its own; the row it stands in does nothing. */
export function SoLink({ doc, style }: { doc: string; style?: CSSProperties }) {
  const url = contsOrderUrl(doc);
  if (!url) return <span data-deal-doc="" title={doc} style={style}>{doc}</span>;
  return <a data-deal-doc="" href={url} target="_blank" rel="noopener noreferrer" title={`Open ${doc} in The Conts ERP`} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
    style={{ ...style, color: "var(--crm-rust)", textDecoration: "underline", textUnderlineOffset: "2px" }}>{doc}</a>;
}
