"use client";
/**
 * Cold lead templates' "Send a template when a form comes in" (2026-11-30, mig 20261130041254; desk/vm/form-template.ts).
 * Patched in above the template cards by desk-patches.cjs — the design has no such box; drawn in the cards' own look
 * (white, the rule, radius 18) with the editor's switch. Its draft is its own; Save sends the four together.
 */
import { useEffect, useState } from "react";
import type { CrmFormTemplate } from "@/lib/member/crm-data";
import { FORM_LANGS, sameFormTemplate, type FormTemplateVM } from "./vm/form-template";

const LABEL: React.CSSProperties = { fontSize: "11.5px", fontWeight: 700, letterSpacing: ".08em", color: "var(--crm-muted)" };
const FIELD: React.CSSProperties = { width: "100%", height: "40px", padding: "0 12px", boxSizing: "border-box", borderRadius: "12px", border: "1px solid var(--crm-line)",
  background: "var(--crm-card)", font: "inherit", fontSize: "14px", color: "var(--crm-ink)" };

export function DeskFormTemplate({ v }: { v: FormTemplateVM | null | undefined }) {
  const savedKey = v ? JSON.stringify(v.saved) : "";
  const [draft, setDraft] = useState<CrmFormTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  // A save elsewhere (another tab, the 5 s read) that lands while nothing is being edited is what the box shows.
  useEffect(() => { setDraft(null); }, [savedKey]);
  if (!v) return null;
  const cur = draft ?? v.saved, dirty = !sameFormTemplate(cur, v.saved), lock = !v.can || busy;
  const put = (p: Partial<CrmFormTemplate>) => setDraft({ ...cur, ...p });
  const save = () => {
    if (!dirty || lock) return;
    setBusy(true);
    void v.save(cur).then(ok => { setBusy(false); if (ok) setDraft(null); });
  };
  return (
    <section aria-label="Send a template when a form comes in" style={{ marginBottom: "16px", padding: "18px 20px", background: "var(--crm-card)", border: "1px solid var(--crm-rule)",
      borderRadius: "18px", boxShadow: "0 1px 2px rgba(42,22,12,.04)", display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: "14px" }}>
        <span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "4px" }}>
          <strong style={{ fontSize: "16px", fontWeight: 700, color: "var(--crm-ink)" }}>Send a template when a form comes in</strong>
          <span style={{ fontSize: "13px", color: "var(--crm-muted)", lineHeight: 1.5 }}>Sent straight away to a customer who fills in an Instant Form, in the language they picked. Only Approved templates can be picked.</span>
        </span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: "10px", fontSize: "13px", fontWeight: 650, color: cur.on ? "var(--crm-brown)" : "var(--crm-muted)", whiteSpace: "nowrap" }}>
          {cur.on ? "On" : "Off"}
          <button type="button" role="switch" aria-checked={cur.on} aria-label="Send a template when a form comes in" disabled={lock} onClick={() => put({ on: !cur.on })}
            style={{ position: "relative", width: "44px", height: "26px", padding: 0, border: 0, borderRadius: "13px", background: cur.on ? "var(--crm-brown)" : "var(--crm-line)", cursor: lock ? "default" : "pointer" }}>
            <span style={{ position: "absolute", top: "3px", left: cur.on ? "21px" : "3px", width: "20px", height: "20px", borderRadius: "50%", background: "var(--crm-card)", boxShadow: "0 1px 3px rgba(0,0,0,.2)" }} />
          </button>
        </span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: "12px" }}>
        {FORM_LANGS.map(([key, label]) => {
          const picked = v.options.find(o => o.id === cur[key]);
          return (
            <label key={key} style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={LABEL}>{label.toUpperCase()}</span>
              <select aria-label={label} value={cur[key] ?? ""} disabled={lock} onChange={e => put({ [key]: e.target.value || null })} style={FIELD}>
                <option value="">Don&apos;t send</option>
                {v.options.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {!!picked?.file && <span style={{ fontSize: "12px", color: "var(--crm-oxblood)" }}>Its header is a picture, video or PDF — it is not sent by itself.</span>}
            </label>
          );
        })}
      </div>
      {!v.options.length && <span style={{ fontSize: "12.5px", color: "var(--crm-muted)" }}>No Approved WhatsApp template on this list yet.</span>}
      {v.can && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="button" onClick={save} disabled={!dirty || busy}
            style={{ height: "36px", padding: "0 18px", borderRadius: "18px", border: 0, font: "inherit", fontSize: "13.5px", fontWeight: 650,
              background: dirty ? "var(--crm-rust)" : "var(--crm-line)", color: "var(--crm-on)", cursor: dirty && !busy ? "pointer" : "default" }}>{busy ? "Saving…" : "Save"}</button>
        </div>
      )}
    </section>
  );
}
