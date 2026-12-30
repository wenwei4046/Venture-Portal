// What IR's simpler phone CRM (2026-12-27, crm/shared/ir-simple.ts) needs in the generated screens: marks its look in
// crm.module.css finds a part by (they change nothing anywhere else), and the two pages wrapped so that IR draws its own
// (crm/shared/ir-assign.tsx) while Fair and DC draw what is inside. Run last by gen-panel-1011, gen-sales and
// gen-composer, after white-4a. Each swap must match as often as it says.
const { el } = require("./desk-4a.cjs");
function times(code, a, b, n, what) {
  const got = code.split(a).length - 1;
  if (got !== n) throw new Error(`ir-marks: ${what} matched ${got} times, not ${n}`);
  return code.split(a).join(b);
}
const VEIL = ['background: "rgba(255,255,255,.7)", color: "var(--crm-muted)"', 'background: "var(--crm-veil)", color: "var(--crm-muted)"'];
/** `{!!(cond) && (<>…</>)}` → the part `open` … `close` around what it drew. */
function wrap(code, cond, open, close, what) {
  const S = `{!!(${cond}) && (<>`, i = code.indexOf(S);
  if (i < 0 || code.indexOf(S, i + 1) >= 0) throw new Error(`ir-marks: ${what}`);
  const at = code.indexOf("<div ", i), M = "<div data-wrap ", [, m] = el(M + code.slice(at + 5), M, "div", what), e = m - M.length + 5;
  const end = code.indexOf("</>)}", at + e);
  if (end < 0 || code.slice(at + e, end).trim()) throw new Error(`ir-marks: ${what} holds more than one block`);
  return code.slice(0, i) + `{!!(${cond}) && (${open}` + code.slice(i + S.length, end) + `${close})}` + code.slice(end + 5);
}

const FILES = {
  // The desktop's frame (2026-12-27, desk-root.module.css › IR's own look): its ground, the page column, and every panel beside a page.
  DeskApp(code) {
    code = times(code, '<div style={{ width: `${v.W}px`, height: `${v.H}px`', '<div data-desk-frame="" style={{ width: `${v.W}px`, height: `${v.H}px`', 1, "desk frame");
    code = times(code, '<aside style={{ position: "absolute", left: "0", top: "0", bottom: "0", width: "72px"', '<aside data-desk-mini="" style={{ position: "absolute", left: "0", top: "0", bottom: "0", width: "72px"', 1, "closed side menu");
    code = times(code, '<div style={{ position: "absolute", left: `${v.sbW}px`, top: "56px"', '<div data-desk-page="" style={{ position: "absolute", left: `${v.sbW}px`, top: "56px"', 1, "page column");
    code = times(code, '<div style={{ flex: "1", minWidth: `${v.listMin}px`', '<div data-desk-list="" style={{ flex: "1", minWidth: `${v.listMin}px`', 1, "sheet page");
    // Meta's own names for its permissions: small words IR leaves out (2026-12-30).
    code = times(code, 'fontFamily: "ui-monospace, monospace" }}>{p.code}', 'fontFamily: "ui-monospace, monospace" }} data-ir-small="">{p.code}', 1, "permission codes");
    const n = code.split("<aside className={DX.slideIn} style").length - 1;
    if (n < 8) throw new Error(`ir-marks: ${n} side panels`);
    code = code.split("<aside className={DX.slideIn} style").join('<aside data-desk-side="" className={DX.slideIn} style');
    code = code.split('<aside style={{ flex: "0 0').join('<aside data-desk-side="" style={{ flex: "0 0');
    code = times(code, '<aside style={{ position: "relative", flex: `0 1 ${v.mwtLogW}px`', '<aside data-desk-side="" style={{ position: "relative", flex: `0 1 ${v.mwtLogW}px`', 1, "Work type log");
    code = times(code, "<aside style={v.paneStyle}>", "<aside data-desk-pane=\"\" style={v.paneStyle}>", 1, "pane");
    return times(code, '<div onClick={v.closePane} style={{ position: "absolute", inset: "0"', '<div data-desk-scrim="" onClick={v.closePane} style={{ position: "absolute", inset: "0"', 1, "scrim");
  },
  PanelApp(code) {
    code = times(code, "<span title={v.ld.lx.chanName}", '<span data-chat-av="" title={v.ld.lx.chanName}', 1, "team chat avatar");
    code = times(code, '>{v.ld.ld.sub}</small>', '><span data-ir-only="">{v.ld.ld.ownerName} · </span>{v.ld.ld.sub}</small>', 1, "team chat owner");
    code = times(code, '<p style={{ flex: "none", margin: "0 16px 12px"', '<p data-chat-owner="" style={{ flex: "none", margin: "0 16px 12px"', 1, "team chat owner line");
    code = times(code, '<span style={{ alignSelf: "center", margin: "4px 0 2px", padding: "4px 10px"', '<span data-chat-day="" style={{ alignSelf: "center", margin: "4px 0 2px", padding: "4px 10px"', 1, "team chat day");
    code = times(code, ...VEIL, 1, "team chat day veil");
    code = times(code, '<div style={{ flex: "none", padding: "16px", borderRadius: "16px", background: "var(--crm-ink)"', '<div data-crm-band="" style={{ flex: "none", padding: "16px", borderRadius: "16px", background: "var(--crm-ink)"', 1, "band");
    code = times(code, '<div style={{ position: "absolute", left: "14px", right: "14px", bottom: "96px", zIndex: "10", borderRadius: "16px", background: "var(--crm-ink)"', '<div data-crm-band="" style={{ position: "absolute", left: "14px", right: "14px", bottom: "96px", zIndex: "10", borderRadius: "16px", background: "var(--crm-ink)"', 1, "band over the bar");
    code = wrap(code, "v.fts.open", "<Phone4aWorkType v={v.fts} tabs={v.asx.tabs4}>", "</Phone4aWorkType>", "Member work type");
    code = wrap(code, "v.as.adEdOpen", "<Phone4aAdSplit ae={v.as.ae} inner={v.bp.inner} sheet={v.bp.sheet} enterNext={v.enterNext}>", "</Phone4aAdSplit>", "an ad's split");
    return code.replace(/import \{ ([^}]*) \} from "\.\.\/shared\/phone4a";/, (_, names) => `import { ${[...new Set([...names.split(", "), "Phone4aAdSplit", "Phone4aWorkType"])].sort().join(", ")} } from "../shared/phone4a";`);
  },
  SalesChat(code) {
    code = times(code, "<span title={v.cl.chanName}", '<span data-chat-av="" title={v.cl.chanName}', 1, "chat avatar");
    code = times(code, '<span style={{ alignSelf: "center", margin: "6px 0 2px", padding: "4px 10px"', '<span data-chat-day="" style={{ alignSelf: "center", margin: "6px 0 2px", padding: "4px 10px"', 1, "chat day");
    return times(code, ...VEIL, 1, "chat day veil");
  },
  // The bar: a + opens Attach, which holds Camera and Emoji; the pill keeps the words alone.
  SalesComposer(code) {
    const PILL = '{!(p.recOn) && (<span style={{ flex: "1", minWidth: "0", display: "flex", alignItems: "flex-end", minHeight: "52px", boxSizing: "border-box", padding: "0 4px"';
    code = times(code, PILL, `{!!(p.simple && !p.recOn) && (<span onClick={p.toggleAttach} onMouseDown={p.keep} role="button" aria-label="Add: camera, emoji, photos, a document, replies" title="Add" style={{ flex: "none", width: "44px", height: "52px", display: "grid", placeItems: "center", cursor: "pointer", color: "var(--crm-rust)" }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" style={{ transform: p.attach ? "rotate(45deg)" : "none", transition: "transform 160ms" }}><path d="M12 5v14M5 12h14"></path></svg>
          </span>)}
          ` + PILL.replace("<span style", '<span data-reply-pill="" style').replace('padding: "0 4px"', 'padding: p.simple ? "0 18px" : "0 4px"'), 1, "the pill");
    const S = '<span onClick={p.toggleSticker} onMouseDown={p.keep} title="Sticker"', i = code.indexOf(S);
    if (i < 0) throw new Error("ir-marks: Sticker");
    const [, e] = el(code.slice(i), S, "span", "Sticker");
    code = code.slice(0, i) + "{!p.simple && " + code.slice(i, i + e) + "}" + code.slice(i + e);
    const k = code.indexOf('title="Attach"'), j = code.lastIndexOf("{(<>", k);
    if (k < 0 || j < 0) throw new Error("ir-marks: Attach and Camera");
    return code.slice(0, j) + "{!p.simple && (<>" + code.slice(j + 4);
  },
};
module.exports = (code, name) => (FILES[name] ? FILES[name](code) : code);
