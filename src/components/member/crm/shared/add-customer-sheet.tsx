"use client";
/**
 * Contacts' + and its Add customer sheet (the owner, 2026-11-30: "帮我手机版的contacts 加一个+ 的功能，业务可以自行加一个名单
 * 进来，mark 开单"). The round + sits at the right of Contacts' title (as the Calendar's Book appt); the sheet asks the desktop's
 * Add customer's two things — Name and Phone — a Status (New · Follow up · Won · Lost; Won asks what it always asks: the amount,
 * the quotation and the bank slip; Lost asks why) (the Calendar's own rows, WonFiles). Behaviour: sales/vm/add-customer.ts. Mounted in the
 * generated Contacts by phone-4a.cjs › contacts.
 */
import type { CSSProperties } from "react";
import type { AddCustomerVM } from "../sales/vm/add-customer";
import { Ic } from "./icons4a";
import { WonFiles } from "./won-files";
import { typePx } from "./type";
import { SOURCE_SUGGESTIONS } from "./add-source";

const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", padding: 0, margin: 0, boxSizing: "border-box" };
const LABEL: CSSProperties = { fontSize: typePx(12), fontWeight: 700, letterSpacing: ".04em", color: "var(--crm-muted)" };
const FIELD: CSSProperties = { height: "46px", boxSizing: "border-box", padding: "0 14px", borderRadius: "12px", border: "1px solid var(--crm-rule)", background: "var(--crm-page)", font: "inherit", fontSize: typePx(15), color: "var(--crm-ink)", outline: "none", width: "100%" };

export function AddCustomer({ v }: { v: AddCustomerVM | null }) {
  if (!v) return null;
  const ok = !v.problem && !v.busy;
  return (
    <>
      <button type="button" onClick={v.openSheet} data-add-customer="" aria-label="Add customer" title="Add customer"
        style={{ ...BTN, flex: "none", width: "40px", height: "40px", borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--crm-rust)", color: "#fff" }}>
        <Ic name="plus" size={20} />
      </button>
      {v.open && (
        <div onClick={v.close} data-add-sheet="" style={{ position: "absolute", inset: 0, zIndex: 8, background: "rgba(42,22,12,.32)", animation: "fadeIn 200ms ease-out", display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <div onClick={e => e.stopPropagation()} style={{ animation: "sheetUp 320ms cubic-bezier(.2,.8,.2,1)", maxHeight: "94%", overflowY: "auto", scrollbarWidth: "none", boxSizing: "border-box", background: "#fff", borderRadius: "24px 24px 0 0", padding: "10px 20px calc(22px + var(--sheet-safe, 0px))", display: "flex", flexDirection: "column", gap: "14px" }}>
            <span style={{ alignSelf: "center", width: "36px", height: "4px", borderRadius: "2px", background: "var(--crm-rule)" }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
              <h2 style={{ margin: 0, fontSize: typePx(20), fontWeight: 700, letterSpacing: "-.02em" }}>Add customer</h2>
              {!v.locked && <button type="button" onClick={v.close} style={{ ...BTN, fontSize: typePx(14), fontWeight: 600, color: "var(--crm-muted)" }}>Cancel</button>}
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={LABEL}>NAME <b style={{ color: "var(--crm-oxblood)" }}>*</b></span>
              <input value={v.name} onChange={v.setName} disabled={v.locked} placeholder="e.g. Mr. Lim" autoComplete="off" style={FIELD} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={LABEL}>PHONE (WHATSAPP) <b style={{ color: "var(--crm-oxblood)" }}>*</b></span>
              <input value={v.phone} onChange={v.setPhone} disabled={v.locked} placeholder="e.g. 012-345 6789" inputMode="tel" autoComplete="off" style={FIELD} />
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={LABEL}>SOURCE</span>
              <input value={v.source} onChange={e => v.setSource(e.target.value)} disabled={v.locked} placeholder="e.g. Cold call, from property list" maxLength={80} autoComplete="off" data-add-source="" aria-label="Source" style={FIELD} />
              {!v.locked && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {SOURCE_SUGGESTIONS.map(s => {
                    const on = v.source.trim().toLowerCase() === s.toLowerCase();
                    return (
                      <button key={s} type="button" onClick={() => v.setSource(on ? "" : s)} data-source-chip=""
                        style={{ ...BTN, height: "30px", padding: "0 12px", borderRadius: "15px", border: `1px solid ${on ? "var(--crm-brown)" : "var(--crm-rule)"}`, background: on ? "var(--crm-tint-follow)" : "#fff", fontSize: typePx(13), fontWeight: 600, color: "var(--crm-ink)" }}>
                        {s}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {/* Status (the owner, 2026-12-09: "won 那边改成status (New, Follow Up, won ,lost)"): Won asks the amount and the
                files as before, Lost asks why. */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <span style={LABEL}>STATUS</span>
              <div role="radiogroup" aria-label="Status" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                {v.statuses.map(x => (
                  <button key={x.value} type="button" role="radio" aria-checked={x.on} onClick={x.pick} disabled={v.locked && !x.on} data-add-status={x.value}
                    style={{ ...BTN, height: "34px", padding: "0 14px", borderRadius: "17px", border: `1px solid ${x.on ? "var(--crm-brown)" : "var(--crm-rule)"}`, background: x.on ? "var(--crm-tint-follow)" : "#fff", fontSize: typePx(14), fontWeight: 600, color: "var(--crm-ink)" }}>
                    {x.label}
                  </button>
                ))}
              </div>
            </div>
            {v.lost && (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                <span style={LABEL}>WHY LOST <b style={{ color: "var(--crm-oxblood)" }}>*</b></span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {v.lostReasons.map(x => (
                    <button key={x.value} type="button" onClick={x.pick} data-lost-reason={x.value}
                      style={{ ...BTN, height: "34px", padding: "0 14px", borderRadius: "17px", border: `1px solid ${x.on ? "var(--crm-brown)" : "var(--crm-rule)"}`, background: x.on ? "var(--crm-tint-follow)" : "#fff", fontSize: typePx(14), fontWeight: 600, color: "var(--crm-ink)" }}>
                      {x.label}
                    </button>
                  ))}
                </div>
                {v.lostReasons.some(x => x.on && x.value === "other") && (
                  <input value={v.lostNote} onChange={v.setLostNote} placeholder="What happened?" maxLength={200} autoComplete="off" aria-label="What happened" style={FIELD} />
                )}
              </div>
            )}
            {v.won && (
              <>
                <label style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  <span style={LABEL}>AMOUNT (RM) <b style={{ color: "var(--crm-oxblood)" }}>*</b></span>
                  <input value={v.amount} onChange={v.setAmount} placeholder="e.g. 12,000" inputMode="decimal" autoComplete="off" style={FIELD} />
                </label>
                <WonFiles v={v.files} />
              </>
            )}
            {!!v.note && <span style={{ fontSize: typePx(13), color: "var(--crm-oxblood)" }}>{v.note}</span>}
            <button type="button" onClick={() => void v.save()} disabled={!ok} data-add-save=""
              style={{ ...BTN, height: "50px", borderRadius: "25px", background: ok ? "var(--crm-rust)" : "var(--crm-line)", color: "#fff", fontSize: typePx(16), fontWeight: 650 }}>
              {v.go}
            </button>
            {!!v.problem && !v.busy && <span style={{ alignSelf: "center", marginTop: "-6px", fontSize: typePx(12), color: "var(--crm-muted)" }}>{v.problem}</span>}
          </div>
        </div>
      )}
    </>
  );
}
