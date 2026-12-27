"use client";
/**
 * Cold lead templates › Categories (2026-12-11, mig 20261211120000; desk/vm/template-groups.ts). Patched in above the
 * template cards by desk-patches.cjs, after "Send a template when a form comes in", in the same card look. Two parts:
 * the list of categories (a draft of its own — add, rename, remove — one Save), and each template with a pill per
 * category, a tap putting it in or taking it out at once (that template's ticks only).
 */
import { useEffect, useState } from "react";
import type { CrmTemplateGroup } from "@/lib/member/crm-data";
import { groupListProblem, newGroupId, sameGroupList, type TemplateGroupsVM } from "./vm/template-groups";

const LABEL: React.CSSProperties = { fontSize: "11.5px", fontWeight: 700, letterSpacing: ".08em", color: "var(--crm-muted)" };
const FIELD: React.CSSProperties = { height: "36px", padding: "0 12px", boxSizing: "border-box", borderRadius: "12px", border: "1px solid var(--crm-line)",
  background: "var(--crm-card)", font: "inherit", fontSize: "14px", color: "var(--crm-ink)" };
const pill = (on: boolean, lock: boolean): React.CSSProperties => ({ height: "30px", padding: "0 12px", borderRadius: "15px", font: "inherit", fontSize: "13px", fontWeight: 650,
  border: on ? "1px solid var(--crm-rust)" : "1px solid var(--crm-line)", background: on ? "var(--crm-tint-attention)" : "var(--crm-card)", color: on ? "var(--crm-rust)" : "var(--crm-muted)",
  cursor: lock ? "default" : "pointer" });

export function DeskTemplateGroups({ v }: { v: TemplateGroupsVM | null | undefined }) {
  const savedKey = v ? JSON.stringify(v.groups) : "";
  const [draft, setDraft] = useState<CrmTemplateGroup[] | null>(null);
  const [adding, setAdding] = useState("");
  const [busy, setBusy] = useState(false);
  const [ticking, setTicking] = useState<string | null>(null);
  useEffect(() => { setDraft(null); }, [savedKey]);
  if (!v) return null;
  const cur = draft ?? v.groups, dirty = !sameGroupList(cur, v.groups), problem = dirty ? groupListProblem(cur) : null, lock = !v.can || busy;
  const add = () => {
    const n = adding.trim();
    if (!n || lock) return;
    setDraft([...cur, { id: newGroupId(), name: n }]);
    setAdding("");
  };
  const save = () => {
    if (!dirty || problem || lock) return;
    setBusy(true);
    void v.saveList(cur).then(ok => { setBusy(false); if (ok) setDraft(null); });
  };
  const tick = (tid: string, has: string[], gid: string) => {
    if (!v.can || ticking || dirty) return;
    setTicking(tid);
    void v.setGroups(tid, has.includes(gid) ? has.filter(g => g !== gid) : [...has, gid]).then(() => setTicking(null));
  };
  return (
    <section aria-label="Template categories" style={{ marginBottom: "16px", padding: "18px 20px", background: "var(--crm-card)", border: "1px solid var(--crm-rule)",
      borderRadius: "18px", boxShadow: "0 1px 2px rgba(42,22,12,.04)", display: "flex", flexDirection: "column", gap: "14px" }}>
      <span style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
        <strong style={{ fontSize: "16px", fontWeight: 700, color: "var(--crm-ink)" }}>Categories</strong>
        <span style={{ fontSize: "13px", color: "var(--crm-muted)", lineHeight: 1.5 }}>Put each template in the categories you choose — one template can be in several. Salespeople filter by category when they send a template.</span>
      </span>

      <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
        <span style={LABEL}>CATEGORIES</span>
        {cur.map((g, i) => (
          <div key={g.id} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input aria-label={`Category ${i + 1} name`} value={g.name} maxLength={40} disabled={lock}
              onChange={e => setDraft(cur.map(x => (x.id === g.id ? { ...x, name: e.target.value } : x)))} style={{ ...FIELD, flex: "1", minWidth: 0 }} />
            <span style={{ fontSize: "12.5px", color: "var(--crm-muted)", whiteSpace: "nowrap" }}>
              {(n => `${n} template${n === 1 ? "" : "s"}`)(v.templates.filter(t => t.groups.includes(g.id)).length)}
            </span>
            {v.can && (
              <button type="button" aria-label={`Remove ${g.name}`} disabled={lock} onClick={() => setDraft(cur.filter(x => x.id !== g.id))}
                style={{ width: "32px", height: "32px", borderRadius: "16px", border: "1px solid var(--crm-line)", background: "var(--crm-card)", color: "var(--crm-oxblood)", fontSize: "16px", cursor: lock ? "default" : "pointer" }}>×</button>
            )}
          </div>
        ))}
        {!cur.length && <span style={{ fontSize: "13px", color: "var(--crm-muted)" }}>No category yet.</span>}
        {v.can && (
          <div style={{ display: "flex", gap: "8px" }}>
            <input aria-label="New category" placeholder="New category, e.g. Video ad A" value={adding} maxLength={40} disabled={lock}
              onChange={e => setAdding(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); add(); } }} style={{ ...FIELD, flex: "1", minWidth: 0 }} />
            <button type="button" onClick={add} disabled={lock || !adding.trim()}
              style={{ height: "36px", padding: "0 14px", borderRadius: "18px", border: "1px solid var(--crm-line)", background: "var(--crm-card)", font: "inherit", fontSize: "13.5px", fontWeight: 650,
                color: adding.trim() ? "var(--crm-ink)" : "var(--crm-faint)", cursor: adding.trim() && !lock ? "pointer" : "default" }}>+ Add</button>
          </div>
        )}
        {v.can && dirty && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "12px" }}>
            {!!problem && <span role="alert" style={{ fontSize: "12.5px", color: "var(--crm-oxblood)" }}>{problem}</span>}
            <button type="button" onClick={() => setDraft(null)} disabled={busy}
              style={{ height: "36px", padding: "0 14px", borderRadius: "18px", border: 0, background: "transparent", font: "inherit", fontSize: "13.5px", fontWeight: 650, color: "var(--crm-muted)", cursor: "pointer" }}>Cancel</button>
            <button type="button" onClick={save} disabled={!!problem || busy}
              style={{ height: "36px", padding: "0 18px", borderRadius: "18px", border: 0, font: "inherit", fontSize: "13.5px", fontWeight: 650,
                background: problem ? "var(--crm-line)" : "var(--crm-rust)", color: "var(--crm-on)", cursor: problem || busy ? "default" : "pointer" }}>{busy ? "Saving…" : "Save categories"}</button>
          </div>
        )}
      </div>

      {!!v.groups.length && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <span style={LABEL}>WHICH TEMPLATE GOES WHERE</span>
          {dirty && <span style={{ fontSize: "12.5px", color: "var(--crm-muted)" }}>Save the categories first.</span>}
          {!v.templates.length && <span style={{ fontSize: "13px", color: "var(--crm-muted)" }}>No WhatsApp template on this list yet.</span>}
          {v.templates.map(t => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "12px", padding: "8px 0", borderTop: "1px solid var(--crm-rule-soft)", opacity: ticking === t.id ? 0.6 : 1 }}>
              <span style={{ width: "240px", flex: "none", minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                <span style={{ fontSize: "14px", fontWeight: 650, color: "var(--crm-ink)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.name}</span>
                <span style={{ fontSize: "12px", color: "var(--crm-muted)" }}>{t.status}{t.on ? " · On" : ""}</span>
              </span>
              <span style={{ flex: "1", display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {v.groups.map(g => {
                  const on = t.groups.includes(g.id), lk = !v.can || dirty || !!ticking;
                  return (
                    <button key={g.id} type="button" aria-pressed={on} aria-label={`${t.name} in ${g.name}`} disabled={lk} onClick={() => tick(t.id, t.groups, g.id)} style={pill(on, lk)}>
                      {on ? "✓ " : ""}{g.name}
                    </button>
                  );
                })}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
