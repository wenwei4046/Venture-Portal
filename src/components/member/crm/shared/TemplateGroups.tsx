"use client";
/**
 * Cold lead templates in groups (mig 20261211180000; shared/template-groups-vm.ts): the filter's pills, a template's
 * group picker and the By ad list, drawn by hand in the template cards' own look (white, the rule, radius 16) — the
 * designs have no such parts. Patched into the desktop's Settings (desk-patches.cjs) and the phone panel's Cold lead
 * templates (panel-1011-patches.cjs).
 */
import { useEffect, useState, type CSSProperties, type MouseEvent } from "react";
import { GROUP_MAX } from "@/lib/member/crm-template-groups";
import { typePx } from "./type";
import type { TemplateGroupsVM } from "./template-groups-vm";

const PILL = (on: boolean): CSSProperties => ({ flex: "none", display: "inline-flex", alignItems: "center", gap: "6px", height: "32px", padding: "0 12px",
  borderRadius: "16px", border: `1px solid ${on ? "var(--crm-rust)" : "var(--crm-line)"}`, background: on ? "var(--crm-tint-attention)" : "#fff",
  color: on ? "var(--crm-rust)" : "var(--crm-ink)", fontSize: typePx(13), fontWeight: 650, cursor: "pointer", whiteSpace: "nowrap", font: "inherit" });

/** All · each group · No group, with counts. Nothing while no template has a group. */
export function TemplateGroupPills({ v }: { v: TemplateGroupsVM | null | undefined }) {
  if (!v?.pills.length) return null;
  return (
    <div role="tablist" aria-label="Template groups" data-tpl-groups style={{ flex: "none", display: "flex", gap: "6px", overflowX: "auto", scrollbarWidth: "none", padding: "2px 0" }}>
      {v.pills.map(p => (
        <button key={p.key || "none"} type="button" role="tab" aria-selected={p.on} onClick={p.pick} style={PILL(p.on)}>
          {p.label}<span style={{ fontSize: typePx(11.5), fontWeight: 700, opacity: .7 }}>{p.n}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * A template's group: its name in a field (the list's names offered), saved on Enter or on leaving it. Empty takes it
 * off. Read-only without CRM · Manage.
 */
export function TemplateGroupPick({ group, names, can, save }: { group: string | null | undefined; names: string[]; can: boolean; save: (g: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(null); }, [group]);
  const cur = draft ?? group ?? "";
  const listId = "tpl-group-names";
  const commit = () => {
    if (draft == null || busy || draft.trim() === (group ?? "")) { setDraft(null); return; }
    setBusy(true);
    void save(draft).then(ok => { setBusy(false); if (!ok) setDraft(null); });
  };
  const stop = (e: MouseEvent) => e.stopPropagation();
  return (
    <label onClick={stop} style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: typePx(12), color: "var(--crm-muted)", fontWeight: 650 }}>
      Group
      <input value={cur} disabled={!can || busy} list={listId} maxLength={GROUP_MAX} placeholder={can ? "No group" : "—"}
        aria-label="Template group" onChange={e => setDraft(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setDraft(null); }}
        style={{ flex: "1", minWidth: "0", maxWidth: "220px", height: "30px", padding: "0 10px", boxSizing: "border-box", borderRadius: "10px",
          border: "1px solid var(--crm-line)", background: cur ? "var(--crm-tint-attention)" : "#fff", font: "inherit", fontSize: typePx(13), fontWeight: 600, color: "var(--crm-ink)" }} />
      <datalist id={listId}>{names.map(n => <option key={n} value={n} />)}</datalist>
    </label>
  );
}

/** By ad: each ad's groups offered first in its customers' cold chat. Folded until opened. */
export function TemplateGroupsByAd({ v }: { v: TemplateGroupsVM | null | undefined }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  if (!v?.names.length) return null;
  const rows = all ? v.ads : v.ads.slice(0, 8);
  return (
    <section aria-label="Templates by ad" style={{ flex: "none", padding: "14px 16px", background: "#fff", border: "1px solid var(--crm-rule)", borderRadius: "16px",
      display: "flex", flexDirection: "column", gap: "10px" }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        style={{ all: "unset", display: "flex", alignItems: "center", gap: "10px", cursor: "pointer" }}>
        <span style={{ flex: "1", minWidth: "0", display: "flex", flexDirection: "column", gap: "3px" }}>
          <strong style={{ fontSize: typePx(15), fontWeight: 700, color: "var(--crm-ink)" }}>By ad</strong>
          <span style={{ fontSize: typePx(12.5), color: "var(--crm-muted)", lineHeight: 1.45 }}>A customer from the ad is offered its groups&apos; templates first (★), the rest below.</span>
        </span>
        <span aria-hidden style={{ fontSize: typePx(13), color: "var(--crm-rust)", fontWeight: 650 }}>{open ? "Hide" : "Show"}</span>
      </button>
      {open && (!rows.length
        ? <span style={{ fontSize: typePx(12.5), color: "var(--crm-muted)" }}>No WhatsApp customer has come from an ad yet.</span>
        : <>
          {rows.map(a => (
            <div key={a.ad} style={{ display: "flex", flexDirection: "column", gap: "6px", paddingTop: "10px", borderTop: "1px solid var(--crm-rule)" }}>
              <span style={{ display: "flex", alignItems: "baseline", gap: "8px" }}>
                <strong style={{ flex: "1", minWidth: "0", fontSize: typePx(13.5), fontWeight: 650, color: "var(--crm-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.name}</strong>
                <span style={{ flex: "none", fontSize: typePx(11.5), color: "var(--crm-faint)" }}>{a.leads} lead{a.leads === 1 ? "" : "s"}</span>
              </span>
              <span style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {a.groups.map(g => (
                  <button key={g.name} type="button" aria-pressed={g.on} disabled={!v.can || v.busy} onClick={g.toggle}
                    style={{ ...PILL(g.on), height: "28px", padding: "0 10px", fontSize: typePx(12.5), cursor: v.can && !v.busy ? "pointer" : "default" }}>
                    {g.on ? "★ " : ""}{g.name}
                  </button>
                ))}
              </span>
            </div>
          ))}
          {v.ads.length > 8 && (
            <button type="button" onClick={() => setAll(x => !x)} style={{ all: "unset", alignSelf: "flex-start", fontSize: typePx(12.5), fontWeight: 650, color: "var(--crm-rust)", cursor: "pointer" }}>
              {all ? "Show fewer" : `Show all ${v.ads.length} ads`}
            </button>
          )}
        </>)}
    </section>
  );
}
