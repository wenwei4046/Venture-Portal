"use client";
/**
 * The viewer's own marketing fee, typed in place (the owner, 2026-11-27: "RM 2500 的 marketing fee 变成可调整式，意思是当我调整为0时，
 * 我的其他数据也会跟着变动 … 不同的人去看数据，要求的价值有不同"; "DC & IR 都一样"). One figure a brand a month for every brand;
 * kept per person on the server (crm_save_ui_pref "mktFee"), so the desktop and the phone read the same — Marketing fee,
 * Total cost, Per lead and ROAS on Overview and Ads Performance all follow it. RM 0 leaves the fee out of them.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { FEE_DEFAULT, feeTyped } from "../desk/vm/adsperf";
import { PHONE_TYPE, typePx } from "./type";

const rm = (n: number) => `RM ${n.toLocaleString("en-MY", { maximumFractionDigits: 2 })}`;

export function FeeEdit({ value, save, tone = "ink", size = 12.5, style, tile }: {
  value: number; save?: (n: number) => void; tone?: "ink" | "light"; size?: number; style?: CSSProperties;
  /** The words of a figure's tile — name, figure, Change — for a card the caller draws (IR's All figures, ir-insight.tsx). */
  tile?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (text != null) box.current?.select(); }, [text != null]); // eslint-disable-line react-hooks/exhaustive-deps
  const muted = tone === "light" ? "var(--crm-hero-label)" : "var(--crm-muted)";
  const ink = tone === "light" ? "var(--crm-on)" : "var(--crm-ink)";
  const font: CSSProperties = { fontFamily: "Inter, sans-serif", fontWeight: 500, fontSize: typePx(size), fontVariantNumeric: "tabular-nums" };
  const done = () => {
    if (text == null) return;
    const n = feeTyped(text);
    setText(null);
    if (n != null && n !== value) save?.(n);
  };
  const field = (
    <input ref={box} value={text ?? ""} inputMode="decimal" aria-label="Marketing fee a brand a month" onChange={e => setText(e.target.value)} onBlur={done}
      onKeyDown={e => { if (e.key === "Enter") done(); if (e.key === "Escape") setText(null); }}
      style={{ width: "76px", padding: "2px 6px", borderRadius: "6px", border: "1px solid var(--crm-line)", background: "var(--crm-card)", color: "var(--crm-ink)", ...font }} />
  );
  const plain: CSSProperties = { border: 0, margin: 0, padding: 0, background: "transparent", font: "inherit", textAlign: "left", color: "inherit" };
  const small: CSSProperties = { fontSize: typePx(13 / PHONE_TYPE), lineHeight: 1.35 };
  if (tile) return text == null ? (
    <button type="button" disabled={!save} onClick={() => setText(String(value))} aria-label={`Marketing fee ${rm(value)} a brand a month${save ? ", change" : ""}`}
      style={{ ...plain, flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", cursor: save ? "pointer" : "default" }}>
      <span style={{ fontSize: typePx(14 / PHONE_TYPE), color: muted }}>Marketing fee</span>
      <span style={{ display: "flex", flexDirection: "column" }}><span style={{ fontSize: typePx(22 / PHONE_TYPE), fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 }}>{rm(value)}</span>{save && <span style={{ ...small, fontWeight: 600, color: "var(--crm-rust)" }}>Change</span>}</span>
    </button>
  ) : (<>
    <span style={{ fontSize: typePx(14 / PHONE_TYPE), color: muted }}>Marketing fee</span>
    <span style={{ display: "flex", alignItems: "center", gap: "8px" }}><span style={{ flex: "0 1 auto", minWidth: 0 }}>{field}</span>
      <button type="button" onMouseDown={e => { e.preventDefault(); setText(null); if (value !== FEE_DEFAULT) save?.(FEE_DEFAULT); }} style={{ ...plain, ...small, minHeight: "32px", fontWeight: 600, color: "var(--crm-rust)", cursor: "pointer" }}>Reset</button></span>
    <span style={{ ...small, color: muted }}>each brand, each month</span>
  </>);
  return (
    <span data-fee-edit="" style={{ display: "inline-flex", alignItems: "center", gap: "6px", whiteSpace: "nowrap", color: muted, ...font, ...style }}
      onClick={e => e.stopPropagation()}>
      <span>Marketing fee</span>
      {text == null ? (
        <button type="button" disabled={!save} onClick={() => setText(String(value))} title={save ? "Change the marketing fee you see (each brand, each month)" : undefined}
          aria-label={`Marketing fee ${rm(value)} a brand a month${save ? ", change" : ""}`}
          style={{ border: 0, margin: 0, padding: "2px 8px", borderRadius: "999px", background: tone === "light" ? "rgba(255,255,255,.18)" : "var(--crm-field)", color: ink, cursor: save ? "pointer" : "default", ...font }}>
          {rm(value)}{save ? " ✎" : ""}
        </button>
      ) : (
        <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
          <span>RM</span>
          {field}
          {value !== FEE_DEFAULT && <button type="button" onMouseDown={e => { e.preventDefault(); setText(null); save?.(FEE_DEFAULT); }}
            style={{ border: 0, background: "transparent", padding: 0, color: tone === "light" ? "var(--crm-on)" : "var(--crm-rust)", cursor: "pointer", ...font }}>Reset</button>}
        </span>
      )}
      <span>/ brand / month</span>
    </span>
  );
}
