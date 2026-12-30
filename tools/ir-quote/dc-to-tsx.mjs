// IR Quote (2026-11-05): turns a Claude Design "Design Component" template (`.design/ir-quote/…/*.dc.html`) into a
// TSX render function, so the app draws exactly what the prototype draws — every inline style, every hover, every
// animation — without anybody retyping 5,000 lines of markup. It follows the prototype runtime's own rules
// (`support.js` › compileTemplate): `{{ path }}` holes, `<sc-if value>`, `<sc-for list as>`, `style-hover|focus` pseudo
// classes, camelCase attributes, raw table/select tags. Three things change on the way, all in the generated CSS and
// styles, never the layout:
//   · a hex colour in a template becomes `var(--irq-c-<hex>)`, declared once in `ir-quote.css` (no hex in components);
//   · Manrope / Space Grotesk / Chivo Mono / Inter read the app's next/font variables;
//   · the prototype's global rules (placeholder colour, keyframes) are scoped under `[data-irq]`.
//
//   node tools/ir-quote/dc-to-tsx.mjs            — regenerates src/components/member/app/irq/tpl/* and irq/ir-quote.css
//
// The output is generated: edit the prototype or this script, never the files it writes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Window } from "happy-dom";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const SRC = join(ROOT, ".design/ir-quote/design_handoff_ir_quote");
const OUT = join(ROOT, "src/components/member/app/irq/tpl");
const CSS_OUT = join(ROOT, "src/components/member/app/irq/irq-css.ts");

const FILES = [
  ["IR Quote v10.dc.html", "QuoteTpl"],
  ["Quote Settings v4.dc.html", "SettingsTpl"],
  ["Quote Settings Mobile.dc.html", "SettingsMobileTpl"],
];

// ── where the app takes over from the prototype ──
// The prototypes draw their own stand-ins for the app around them (a sidebar, a header's account switcher, links to
// each other's .html files, 100vh roots). Each patch below is the ONLY change to the prototype's markup: it hands that
// spot to a value the app's logic sets, and must find its anchor exactly `count` times or the script stops.
const NAV_BTN = '<button style="display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 0 8px;border:0;background:transparent;color:#6B6B66">';
const PATCHES = {
  "IR Quote v10.dc.html": [
    // Move or copy to another category (the user, 2026-12-28: "quotation 的items 可以移来移去不同的catagory", "能不能长按就能移来移去，
    // 同时能复制"): a row is held and dragged (lib/line-drag.ts, by these marks); an icon beside Change opens the same as choices.
    ['<div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px 12px;padding:{{ cz.rowPad }};', '<div data-line="{{ l.lineId }}" style="-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;display:flex;align-items:center;flex-wrap:wrap;gap:10px 12px;padding:{{ cz.rowPad }};'],
    ['<div style="display:flex;align-items:center;gap:10px;margin:{{ cz.hMargin }};', '<div data-cathead="" style="-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;display:flex;align-items:center;gap:10px;margin:{{ cz.hMargin }};'],
    ['<button onClick="{{ zt.pick }}"', '<button data-cztab="{{ zt.key }}" onClick="{{ zt.pick }}"'],
    // + Category in Customize: a salesperson names a category of the quotation's own (the user, 2026-12-27: "增加+號，業務可以自己加catagory,
    // 比方說masterroom, 2nd room 之類的"), its bin beside its name, and where the page scrolls to when it is made.
    ["<div style=\"display:flex;align-items:baseline;justify-content:space-between;gap:10px;padding:{{ cgPad }}\">\n              <span style=\"font-size:11.5px;font-weight:700;letter-spacing:.12em;color:#6B6B66\">{{ cg.label }}</span>\n              <span style=\"font-size:12.5px;color:#6B6B66;font-variant-numeric:tabular-nums\">{{ cg.sum }}</span>\n            </div>", "<div style=\"display:flex;align-items:center;gap:10px;padding:{{ cgPad }}\">\n              <span style=\"font-size:11.5px;font-weight:700;letter-spacing:.12em;color:#6B6B66\">{{ cg.label }}</span>\n              <span style=\"margin-left:auto;font-size:12.5px;color:#6B6B66;font-variant-numeric:tabular-nums\">{{ cg.sum }}</span>\n              <button type=\"button\" onClick=\"{{ cg.addCat }}\" style=\"flex:0 0 auto;display:flex;align-items:center;gap:5px;height:32px;padding:0 12px 0 9px;border:0;border-radius:16px;background:#FFEBD9;color:#B35A00;font-size:12.5px;font-weight:700\"><svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2.6\" strokeLinecap=\"round\"><path d=\"M12 5v14M5 12h14\"></path></svg>Category</button>\n            </div>\n            <sc-if value=\"{{ cg.catBox }}\" hint-placeholder-val=\"{{ false }}\"><div style=\"display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:14px;border:1px solid #E7E7E2;background:#FFFFFF\"><div style=\"display:flex;gap:8px\"><input value=\"{{ cg.catBox.v }}\" onChange=\"{{ cg.catBox.on }}\" onKeyDown=\"{{ cg.catBox.onKey }}\" maxLength=\"{{ cg.catBox.max }}\" autoFocus=\"{{ true }}\" aria-label=\"Category name\" placeholder=\"Category name\" style=\"flex:1;min-width:0;height:42px;padding:0 12px;box-sizing:border-box;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:14px;color:#1F1F1C;outline:none;font-family:inherit\"><button type=\"button\" onClick=\"{{ cg.catBox.add }}\" style=\"flex:0 0 auto;height:42px;padding:0 16px;border:0;border-radius:10px;background:#111111;color:#FFFFFF;font-size:14px;font-weight:700\">Add</button><button type=\"button\" onClick=\"{{ cg.catBox.close }}\" style=\"flex:0 0 auto;height:42px;padding:0 6px;border:0;background:transparent;color:#6B6B66;font-size:13.5px;font-weight:600\">Cancel</button></div><sc-if value=\"{{ cg.catBox.error }}\" hint-placeholder-val=\"{{ false }}\"><span role=\"alert\" style=\"font-size:12.5px;color:#A3371A\">{{ cg.catBox.error }}</span></sc-if><div style=\"display:flex;flex-wrap:wrap;gap:6px\"><sc-for list=\"{{ cg.catBox.ideas }}\" as=\"ix\" hint-placeholder-count=\"3\"><button type=\"button\" onClick=\"{{ ix.pick }}\" style=\"height:34px;padding:0 12px;border-radius:17px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:12.5px;font-weight:600\">{{ ix.label }}</button></sc-for></div></div></sc-if>"],
    ["<span style=\"margin-left:auto;min-width:{{ cz.cntW }};height:{{ cz.cntH }};", "<sc-if value=\"{{ c.own }}\" hint-placeholder-val=\"{{ false }}\"><button type=\"button\" onClick=\"{{ c.remove }}\" aria-label=\"Remove category\" title=\"Remove category\" style=\"flex:0 0 auto;display:flex;align-items:center;gap:5px;height:28px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:#A3371A;font-size:12px;font-weight:650\"><svg width=\"15\" height=\"15\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13\"></path></svg>{{ c.removeText }}</button></sc-if><span style=\"margin-left:auto;min-width:{{ cz.cntW }};height:{{ cz.cntH }};"],
    ["<section style=\"padding:{{ cz.pad }};border-radius:{{ cz.r }};border:{{ cz.b }};", "<section data-cat=\"{{ c.anchor }}\" style=\"padding:{{ cz.pad }};border-radius:{{ cz.r }};border:{{ cz.b }};"],
    // Duplicate on every draft (the user, 2026-12-22: "for the same project n unit type, we can straight away duplicate
    // previous quotation and just amend on customer details n item"): Home's list, the computer's Drafts, the phone's sheet.
    ['<button onClick="{{ dr.remove }}" aria-label="Delete draft" style="flex:0 0 auto;height:30px;', '<button onClick="{{ dr.copy }}" style="flex:0 0 auto;height:30px;padding:0 8px;border:0;border-radius:8px;background:transparent;color:#111111;font-size:12px;font-weight:650" style-hover="background:#F2F2EF">Duplicate</button><button onClick="{{ dr.remove }}" aria-label="Delete draft" style="flex:0 0 auto;height:30px;'],
    ['<button onClick="{{ dr.remove }}" style="height:34px;', '<button onClick="{{ dr.copy }}" style="flex:0 0 auto;height:34px;padding:0 8px;border:0;background:transparent;color:#111111;font-size:12.5px;font-weight:650">Duplicate</button><button onClick="{{ dr.remove }}" style="height:34px;'],
    ["z-index:61;width:340px;", "z-index:61;width:400px;"],
    // Drafts | Done in the same three places, and "Copied from …" on a duplicate (the user, 2026-12-22: "开一个新的叫做done, 也是可以复制再更改 … 这样就可以分开").
    ["<span style=\"font-size:11px;font-weight:700;letter-spacing:.1em;color:#97978F\">DRAFTS</span>","<div style=\"display:flex;gap:2px;padding:3px;border-radius:11px;background:#EEEEEA\"><sc-for list=\"{{ draftTabs }}\" as=\"dt\" hint-placeholder-count=\"2\"><button onClick=\"{{ dt.pick }}\" style=\"height:28px;padding:0 12px;border:0;border-radius:8px;background:{{ dt.bg }};box-shadow:{{ dt.sh }};color:{{ dt.ink }};font-size:12px;font-weight:650;white-space:nowrap\">{{ dt.label }}</button></sc-for></div>"],
    ["<span style=\"font-family:'Space Grotesk',Manrope,sans-serif;font-size:20px;font-weight:700\">Drafts</span>","<div style=\"display:flex;gap:2px;padding:3px;border-radius:11px;background:#EEEEEA\"><sc-for list=\"{{ draftTabs }}\" as=\"dt\" hint-placeholder-count=\"2\"><button onClick=\"{{ dt.pick }}\" style=\"height:34px;padding:0 12px;border:0;border-radius:8px;background:{{ dt.bg }};box-shadow:{{ dt.sh }};color:{{ dt.ink }};font-size:13.5px;font-weight:650;white-space:nowrap\">{{ dt.label }}</button></sc-for></div>"],
    ["text-align:center\">No drafts yet</p>","text-align:center\">{{ noDraftsText }}</p>"],
    ["color:#6B6B66\">No drafts</span>","color:#6B6B66\">{{ noDraftsText }}</span>"],
    ["color:#6B6B66\">No drafts</p>","color:#6B6B66\">{{ noDraftsText }}</p>"],
    ["<span style=\"font-size:12px;color:#6B6B66\">{{ dr.sub }}</span>","<span style=\"font-size:12px;color:#6B6B66\">{{ dr.sub }}</span><sc-if value=\"{{ dr.from }}\" hint-placeholder-val=\"{{ false }}\"><span style=\"font-size:12px;color:#D96E0B;\">{{ dr.from }}</span></sc-if>"],
    ["<span style=\"font-size:12.5px;color:#6B6B66\">{{ dr.sub }}</span>","<span style=\"font-size:12.5px;color:#6B6B66\">{{ dr.sub }}</span><sc-if value=\"{{ dr.from }}\" hint-placeholder-val=\"{{ false }}\"><span style=\"font-size:12.5px;color:#D96E0B;\">{{ dr.from }}</span></sc-if>"],
    // Total price only — a tick under Include style moodboard (phone step 5, computer Export): the quotation then prints
    // no price on any line, only its totals (the user, 2026-12-10: "我要让sales 自己选, 是option"). quote-doc.ts › docCols.
    ...[["#FFFFFF", "\n                \n              </div>"], ["#F7F7F5", "\n                <sc-for list=\"{{ exportsDesk }}\""]].map(([bg, after]) => {
      const end = "{{ mood.sub }}</span></span>\n                  </button>";
      return [end + after, end + `<button type="button" role="checkbox" aria-checked="{{ sumOnly.on }}" onClick="{{ sumOnly.toggle }}" style="display:flex;align-items:flex-start;gap:10px;width:100%;padding:12px;border-radius:12px;border:1px solid #E7E7E2;background:${bg};text-align:left;color:#1F1F1C;font-family:inherit;cursor:pointer"><span style="flex:0 0 20px;width:20px;height:20px;margin-top:1px;border-radius:6px;border:1.5px solid {{ sumOnly.boxBorder }};background:{{ sumOnly.boxBg }};box-sizing:border-box;display:grid;place-items:center;color:#111111"><sc-if value="{{ sumOnly.on }}" hint-placeholder-val="{{ false }}"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10"></path></svg></sc-if></span><span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:2px"><span style="font-size:14px;font-weight:650">Total price only</span><span style="font-size:12px;color:#6B6B66;line-height:1.4">No price on each item — the quotation shows the total only</span></span></button>` + after];
    }),
    // Change item / Add item pick the source first — b2b or the Excel price list — then the item (the user, 2026-11-24:
    // "业务…做 quotation 的时候，可以下拉式选择品项"; chose "先选来源，再选品项"). Shown only while both sources are on.
    ["<div style=\"display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;border-radius:12px;background:#F0F0ED;margin-bottom:14px\">", "<sc-if value=\"{{ srcPick }}\" hint-placeholder-val=\"{{ false }}\"><label style=\"display:flex;align-items:center;gap:10px;margin-bottom:10px\"><span style=\"flex:0 0 auto;font-size:12.5px;font-weight:650;color:#6B6B66\">{{ srcPick.label }}</span><select value=\"{{ srcPick.value }}\" onChange=\"{{ srcPick.onChange }}\" aria-label=\"{{ srcPick.label }}\" style=\"flex:1;min-width:0;height:42px;padding:0 10px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:14px;font-weight:600;color:#1F1F1C\"><sc-for list=\"{{ srcPick.opts }}\" as=\"so\" hint-placeholder-count=\"2\"><option value=\"{{ so.v }}\">{{ so.l }}</option></sc-for></select></label></sc-if><div style=\"display:flex;align-items:center;gap:10px;height:46px;padding:0 14px;border-radius:12px;background:#FFFFFF;border:1px solid #DEDED8;box-sizing:border-box;margin-bottom:14px\">"],
    // Property type on a phone is the phone's own picker (the user, 2026-11-21, an iPhone video: picked once with the
    // keyboard just closed, the design's menu stayed open and no tap reached it or anything under it). An invisible native
    // select lies over the button — the field looks the same, a tap opens iOS's / Android's picker; a computer keeps the menu.
    ["<button type=\"button\" onClick=\"{{ f.toggle }}\" style=\"display:flex;align-items:center;justify-content:space-between;gap:8px;height:42px;padding:0 12px;border-radius:10px;border:1px solid {{ f.selBorder }};box-shadow:{{ f.selRing }};background:#FFFFFF;font-size:15px;color:{{ f.selInk }};box-sizing:border-box;width:100%;font-family:inherit;cursor:pointer;text-align:left\"><span>{{ f.selLabel }}</span><svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#6B6B66\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"m6 9 6 6 6-6\"></path></svg></button>", "<button type=\"button\" onClick=\"{{ f.toggle }}\" style=\"display:flex;align-items:center;justify-content:space-between;gap:8px;height:42px;padding:0 12px;border-radius:10px;border:1px solid {{ f.selBorder }};box-shadow:{{ f.selRing }};background:#FFFFFF;font-size:15px;color:{{ f.selInk }};box-sizing:border-box;width:100%;font-family:inherit;cursor:pointer;text-align:left\"><span>{{ f.selLabel }}</span><svg width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"#6B6B66\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"m6 9 6 6 6-6\"></path></svg></button><select aria-label=\"{{ f.label }}\" value=\"{{ f.value }}\" onChange=\"{{ f.onNative }}\" style=\"display:{{ f.nativeD }};position:absolute;left:0;top:0;width:100%;height:42px;margin:0;opacity:0;font-size:16px;cursor:pointer\"><option value=\"\">Select</option><sc-for list=\"{{ f.opts }}\" as=\"no\" hint-placeholder-count=\"2\"><option value=\"{{ no.label }}\">{{ no.label }}</option></sc-for></select>"],
    // Unit size is in sqft by default, drawn as Budget's "RM" but at the field's right end (the user, 2026-11-11:
    // "默认 sqft（像 budget 一样呈现，但靠右）"); a CRM room count ("3R 2R") keeps the field without it.
    ['<sc-if value="{{ f.isSelect }}" hint-placeholder-val="{{ false }}">', '<sc-if value="{{ f.isSqft }}" hint-placeholder-val="{{ false }}"><span style="position:relative;display:block"><input value="{{ f.value }}" onChange="{{ f.onChange }}" placeholder="{{ f.ph }}" type="text" inputMode="{{ f.sqftMode }}" style="height:42px;padding:0 {{ f.sqftPad }} 0 12px;border-radius:10px;border:1px solid rgba(20,20,18,.12);background:#FFFFFF;font-size:15px;color:#1F1F1C;outline:none;box-sizing:border-box;width:100%" style-focus="border-color:#111111;box-shadow:0 0 0 3px rgba(17,17,17,.12)"><span style="display:{{ f.sqftD }};position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:15px;font-weight:600;color:#6B6B66;pointer-events:none">sqft</span></span></sc-if>\n                    <sc-if value="{{ f.isSelect }}" hint-placeholder-val="{{ false }}">'],
    // Save draft beside Drafts in a computer's header, Drafts' own look (the user, 2026-11-11, on Customize with Change item open:
    // "增加 save button"): the rail's save icon is under the Change item panel while it is open.
    ['<div style="position:relative">\n                <button onClick="{{ toggleDrafts }}"', '<sc-if value="{{ saveHead }}" hint-placeholder-val="{{ false }}"><button onClick="{{ saveDraft }}" title="Save draft" style="display:flex;align-items:center;gap:6px;position:relative;height:36px;padding:0 12px;border-radius:10px;border:0;background:transparent;color:#111111;font-size:13.5px;font-weight:650" style-hover="background:#EEEEEA"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7"></path></svg>Save draft</button></sc-if>\n              <div style="position:relative">\n                <button onClick="{{ toggleDrafts }}"'],
    // Change item / Add item: a Use (Add) button on each option under its price — a chip only shows that option, and the
    // row's own press was not seen as one (the user, 2026-11-11, a coffee table's options open: "我要的是选了家私后 要储存我要的家私").
    ['<span style="flex:0 0 auto;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums;color:{{ o.ink }}">{{ o.delta }}</span>', '<span style="flex:0 0 auto;display:flex;flex-direction:column;align-items:flex-end;gap:8px"><span style="flex:0 0 auto;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums;color:{{ o.ink }}">{{ o.delta }}</span><sc-if value="{{ o.canUse }}" hint-placeholder-val="{{ false }}"><span role="button" onClick="{{ o.use }}" style="display:inline-flex;align-items:center;height:32px;padding:0 14px;border-radius:10px;background:var(--irq-cta);color:var(--irq-on);font-size:13px;font-weight:650;cursor:pointer">{{ o.useLabel }}</span></sc-if></span>'],
    // Three or more Customize tabs on a phone (Sections, 2026-11-09: "overlap"): each label stands over its sum.
    ["style=\"flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 6px;border-radius:8px;", "style=\"flex:1 1 0;min-width:0;display:flex;flex-direction:{{ zt.dir }};align-items:center;justify-content:center;gap:{{ zt.gap }};height:{{ zt.h }};padding:0 6px;border-radius:8px;"],
    // The app's own sidebar on a computer (with its real rows and counts) stands where the prototype drew a copy.
    ['<sc-if value="{{ desk }}" hint-placeholder-val="{{ false }}">\n    <aside', '<sc-if value="{{ deskAside }}" hint-placeholder-val="{{ false }}">\n    <aside'],
    // Fills the app's column rather than the browser window.
    ["height:100vh;width:100%;max-width:{{ frameMax }}", "height:{{ rootH }};width:100%;max-width:{{ frameMax }}"],
    // The phone's bottom bar goes to the app's screens.
    [NAV_BTN, NAV_BTN.replace("<button ", '<button onClick="{{ n.go }}" '), 2],
    // Quote settings opens in the app, for those who may edit it.
    ['<a href="Quote Settings v3 Bold.dc.html"', '<a href="{{ settingsHref }}" onClick="{{ openSettings }}" data-irq-settings="{{ canSettings }}"'],
    // The bar stands on the app's safe area (CLAUDE.md › The installed app).
    ["padding-bottom:env(safe-area-inset-bottom,0px)", "padding-bottom:var(--safe-bottom)"],
    // …and the app's own top bar on a computer (greeting, bell, account), where the prototype drew a stand-in.
    ['<sc-if value="{{ desk }}" hint-placeholder-val="{{ false }}">\n      <header', '<sc-if value="{{ deskHeader }}" hint-placeholder-val="{{ false }}">\n      <header'],
    // A long option or code wraps inside its row; it ran over the price on a phone (the user, 2026-11-06: "overlap").
    ['<span role="button" onClick="{{ ov.pick }}" style="display:inline-flex;align-items:center;height:26px;padding:0 9px;', '<span role="button" onClick="{{ ov.pick }}" style="display:inline-flex;align-items:center;box-sizing:border-box;max-width:100%;min-width:0;min-height:26px;overflow-wrap:anywhere;padding:3px 9px;'],
    ['<span style="font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:#6B6B66">{{ o.code }}</span>', '<span style="min-width:0;overflow-wrap:anywhere;font-family:ui-monospace,Menlo,monospace;font-size:11.5px;color:#6B6B66">{{ o.code }}</span>'],
    // A room type with one version has no Classic / Build in switch (the user, 2026-11-06).
    ['<div style="flex:{{ svCard.segFlex }};display:flex;gap:2px;padding:3px;border-radius:11px;background:#EEEEEA">', '<div data-irq-tabs="{{ styleTabs.length }}" style="flex:{{ svCard.segFlex }};display:flex;gap:2px;padding:3px;border-radius:11px;background:#EEEEEA">'],
    // The Change item sheet's header shows the item being replaced (the user, 2026-11-06), drawn as the list's own photos.
    ['<div style="min-width:0">\n              <p style="margin:0;font-size:11.5px;font-weight:650;letter-spacing:.08em;color:#111111">{{ sheet.eyebrow }}', '<div style="min-width:0;display:flex;align-items:flex-start;gap:12px"><sc-if value="{{ sheet.img }}" hint-placeholder-val="{{ false }}"><span onClick="{{ sheet.zoom }}" title="View larger" style="position:relative;flex:0 0 56px;width:56px;height:52px;border-radius:12px;background:#EEEEEA url(\'{{ sheet.img }}\') center/cover no-repeat;cursor:zoom-in"><span style="position:absolute;right:3px;bottom:3px;width:18px;height:18px;border-radius:50%;background:rgba(255,255,255,.92);display:grid;place-items:center;box-shadow:0 1px 3px rgba(20,20,18,0.15)"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#34342F" strokeWidth="2.4" strokeLinecap="round"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M11 8v6M8 11h6"></path></svg></span></span></sc-if><div style="min-width:0">\n              <p style="margin:0;font-size:11.5px;font-weight:650;letter-spacing:.08em;color:#111111">{{ sheet.eyebrow }}'],
    ['{{ staleText }}</p></sc-if>\n            </div>\n            <button aria-label="Close" onClick="{{ closeSheet }}"', '{{ staleText }}</p></sc-if>\n            </div></div>\n            <button aria-label="Close" onClick="{{ closeSheet }}"'],
    // The bar's round Quote button rises above the bar whole, as Fair's does: Home's page (z-index 25) covered its top half
    // (the user, 2026-11-09, a phone screenshot: "overlap了"). Above Home only — toasts (30) and sheets stay over it.
    // The phone's Quote home as the IR look's canvas has it (the owner, 2026-12-27, the two side by side: "截图2的颜色搭配比较好"): New quote
    // the main button's colour, Drafts | Done underlined with their counts (the "N drafts" tile is gone), each draft its step in five bars.
    ["<button onClick=\"{{ homeNew }}\" style=\"position:relative;overflow:hidden;flex-shrink:0;min-height:140px;display:flex;flex-direction:column;align-items:flex-start;gap:14px;padding:20px;border-radius:20px;border:0;background:#111111;color:#FFFFFF;text-align:left\">\n            <span style=\"position:absolute;right:-30px;top:-30px;width:140px;height:140px;border-radius:50%;background:#F5871F;opacity:.9\"></span>\n            <span style=\"position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:12px;background:#FFFFFF;color:#111111\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2.4\" strokeLinecap=\"round\"><path d=\"M12 5v14M5 12h14\"></path></svg></span>\n            <span style=\"position:relative;display:flex;flex-direction:column;gap:4px\"><span style=\"font-family:'Space Grotesk',Manrope,sans-serif;font-size:21px;font-weight:700;letter-spacing:-.02em\">New quote</span><span style=\"font-size:12.5px;color:#BDBDB5\">Customer · Room · Style · Customize</span></span>\n          </button>\n          <div style=\"display:grid;grid-template-columns:1fr;gap:10px\">\n            <div style=\"display:flex;flex-direction:column;align-items:flex-start;gap:16px;padding:16px;border-radius:16px;background:#FFFFFF;box-shadow:0 1px 2px rgba(20,20,18,.05)\">\n              <span style=\"display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:#FFEBD9;color:#D96E0B\"><svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"1.9\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4\"></path></svg></span>\n              <span style=\"display:flex;flex-direction:column\"><span style=\"font-size:15px;font-weight:700\">{{ homeDraftN }}</span><span style=\"font-size:12px;color:#6B6B66\">In progress</span></span>\n            </div>\n          </div>\n", "<button data-irq-new=\"\" onClick=\"{{ homeNew }}\" style=\"flex-shrink:0;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:22px 20px;border-radius:22px;border:0;background:var(--irq-cta);color:var(--irq-on);text-align:left\">\n            <span style=\"min-width:0;display:flex;flex-direction:column;gap:3px\"><span style=\"font-family:'Space Grotesk',Manrope,sans-serif;font-size:22px;font-weight:700;letter-spacing:-.01em\">New quote</span><span style=\"font-size:14px\">Customer · Room · Style · Customize</span></span>\n            <span style=\"flex:0 0 auto;display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--irq-on);color:var(--irq-cta)\"><svg width=\"24\" height=\"24\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2.2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M12 5v14M5 12h14\"></path></svg></span>\n          </button>\n"],
    ["<div style=\"display:flex;align-items:center;justify-content:space-between;padding:6px 2px 0\"><span style=\"font-size:11.5px;font-weight:700;letter-spacing:.12em;color:#6B6B66\">CONTINUE</span>", "<div style=\"display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #E7E7E2\"><div style=\"display:flex;gap:24px\"><sc-for list=\"{{ draftTabs }}\" as=\"dt\" hint-placeholder-count=\"2\"><button onClick=\"{{ dt.pick }}\" aria-pressed=\"{{ dt.on }}\" style=\"height:44px;margin-bottom:-1px;padding:0;border:0;border-bottom:2px solid {{ dt.line }};background:transparent;color:{{ dt.ink }};font-size:15px;font-weight:600;white-space:nowrap\">{{ dt.label }}</button></sc-for></div>"],
    ["<div style=\"flex-shrink:0;border-radius:16px;background:#FFFFFF;box-shadow:0 1px 2px rgba(20,20,18,.05);overflow:hidden\">\n            <sc-for list=\"{{ homeList }}\" as=\"dr\" hint-placeholder-count=\"3\">\n              <div style=\"display:flex;align-items:center;gap:10px;padding:0 6px 0 14px;border-bottom:1px solid #F2F2EF\">\n                <button onClick=\"{{ dr.open }}\" style=\"flex:1;min-width:0;display:flex;align-items:center;gap:10px;height:60px;padding:0;border:0;background:transparent;text-align:left;color:#1F1F1C\">\n                  <span style=\"flex:1;min-width:0;display:flex;flex-direction:column;gap:2px\"><span style=\"font-size:14.5px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\">{{ dr.name }}</span><span style=\"font-size:12px;color:#97978F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\">{{ dr.meta }}</span></span>\n                  <span style=\"font-size:14px;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums\">{{ dr.total }}</span>\n                </button>\n                <button onClick=\"{{ dr.remove }}\" aria-label=\"Delete draft\" style=\"flex:0 0 auto;min-width:30px;height:30px;padding:0 6px;border:0;border-radius:8px;background:transparent;color:#B5B5AE;font-size:12px;font-weight:650\">{{ dr.delIcon }}</button>\n              </div>\n            </sc-for>\n          </div>\n", "<div style=\"flex-shrink:0;margin-top:-16px\">\n            <sc-for list=\"{{ homeList }}\" as=\"dr\" hint-placeholder-count=\"3\">\n              <div style=\"padding:16px 0 4px;border-bottom:1px solid #E7E7E2\">\n                <button onClick=\"{{ dr.open }}\" style=\"width:100%;display:block;padding:0;border:0;background:transparent;text-align:left;color:#1F1F1C\">\n                  <span style=\"display:flex;align-items:baseline;justify-content:space-between;gap:12px;font-size:16.5px;font-weight:600\"><span style=\"min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\">{{ dr.name }}</span><span style=\"flex:0 0 auto;white-space:nowrap;font-variant-numeric:tabular-nums\">{{ dr.total }}</span></span>\n                  <span style=\"display:block;margin-top:2px;font-size:13.5px;color:#6B6B66;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\">{{ dr.meta }}</span>\n                  <sc-if value=\"{{ dr.from }}\" hint-placeholder-val=\"{{ false }}\"><span style=\"display:block;margin-top:2px;font-size:12.5px;color:#D96E0B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis\">{{ dr.from }}</span></sc-if>\n                  <sc-if value=\"{{ dr.stepText }}\" hint-placeholder-val=\"{{ false }}\"><span aria-hidden=\"true\" style=\"display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:3px;margin-top:12px\"><sc-for list=\"{{ dr.bars }}\" as=\"b\" hint-placeholder-count=\"5\"><span style=\"height:4px;border-radius:2px;background:{{ b.bg }}\"></span></sc-for></span></sc-if>\n                </button>\n                <div style=\"display:flex;align-items:center;gap:4px;margin-top:2px\">\n                  <span style=\"flex:1;min-width:0;font-size:13px;color:#6B6B66\">{{ dr.stepText }}</span>\n                  <button onClick=\"{{ dr.copy }}\" style=\"flex:0 0 auto;display:flex;align-items:center;gap:7px;height:44px;padding:0 8px;border:0;background:transparent;color:#D96E0B;font-size:14px;font-weight:600\"><svg width=\"17\" height=\"17\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"1.8\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M9 9h11v11H9zM5 15H4V4h11v1\"></path></svg>Duplicate</button>\n                  <button onClick=\"{{ dr.remove }}\" aria-label=\"Delete draft\" style=\"flex:0 0 auto;display:grid;place-items:center;min-width:44px;height:44px;margin-right:-12px;padding:0 6px;border:0;background:transparent;color:{{ dr.delInk }};font-size:13px;font-weight:650\"><sc-if value=\"{{ dr.armed }}\" hint-placeholder-val=\"{{ false }}\">Delete?</sc-if><sc-if value=\"{{ dr.calm }}\" hint-placeholder-val=\"{{ true }}\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"1.8\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5\"></path></svg></sc-if></button>\n                </div>\n              </div>\n            </sc-for>\n          </div>\n"],
    ['<div style="position:absolute;inset:0;z-index:25;overflow-y:auto;background:#F7F7F5;', '<div data-irq-home="" style="position:absolute;inset:0;z-index:25;overflow-y:auto;background:#F7F7F5;'],
    ['<nav style="flex:0 0 auto;display:{{ appNavD }};', '<nav data-irq-nav="" style="position:relative;z-index:26;flex:0 0 auto;display:{{ appNavD }};'],
    // No Drive on the quote (the user, 2026-11-09: "drive 是不是没有用处了？没有的话可以删掉"): photos are Quote Settings'.
    ["      <sc-if value=\"{{ wsOpen }}\" hint-placeholder-val=\"{{ false }}\">\n        <div style=\"position:absolute;inset:0;z-index:30;background:#F7F7F5;display:block\">\n          <dc-import name=\"Workspace\" board-key=\"{{ wsKey }}\" quote-label=\"{{ wsLabel }}\" items=\"{{ wsItems }}\" pkg-style=\"{{ wsStyle }}\" styles=\"{{ wsStyles }}\" active-style=\"{{ wsStyleId }}\" furniture=\"{{ wsFurniture }}\" on-close=\"{{ closeWs }}\" hint-size=\"100%,100%\" style=\"display:block;width:100%;height:100%\"></dc-import>\n        </div>\n      </sc-if>\n", ""],
    // A search box asks an iPhone for the keyboard alone (the user, 2026-12-30: "输入时可以只要键盘吗？"): no AutoFill Contact, which
    // "name" in its words brought up, and no suggested words. The ⌃ ⌄ ✓ bar over the keyboard is iOS's own; no page can take it off.
    ['<input value="{{ q }}" onChange="{{ onQuery }}" placeholder="Search by name or code"', '<input type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck="false" enterKeyHint="search" value="{{ q }}" onChange="{{ onQuery }}" placeholder="Search item or code"'],
    ['<input value="{{ crmQ }}" onChange="{{ onCrmQ }}"', '<input type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck="false" enterKeyHint="search" value="{{ crmQ }}" onChange="{{ onCrmQ }}"'],
    // The phone's quotation page (the user, 2026-12-30: "download pdf 换成convert sales order, share 的icon 换成download pdf"): its main
    // button is Convert to Sales Order, the icon beside it Download PDF; Share stands at the page's top right (docFoot).
    ["font-size:17px;font-weight:700\">Quotation</span></div></sc-if>", "font-size:17px;font-weight:700\">Quotation</span><sc-if value=\"{{ docFoot.so }}\" hint-placeholder-val=\"{{ false }}\"><button onClick=\"{{ openShare }}\" aria-label=\"Share\" title=\"Share\" style=\"margin-left:auto;width:40px;height:40px;border-radius:50%;border:0;background:transparent;display:grid;place-items:center;padding:0;color:#1F1F1C\"><svg width=\"20\" height=\"20\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13\"></path></svg></button></sc-if></div></sc-if>"],
    ["<button onClick=\"{{ openShare }}\" aria-label=\"Share\" title=\"Share\" style=\"height:46px;display:grid;place-items:center;padding:0;border-radius:12px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C\"><svg width=\"19\" height=\"19\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13\"></path></svg>", "<button onClick=\"{{ docFoot.icon.run }}\" aria-label=\"{{ docFoot.icon.label }}\" title=\"{{ docFoot.icon.label }}\" style=\"height:46px;display:grid;place-items:center;padding:0;border-radius:12px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C\"><svg width=\"19\" height=\"19\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"{{ docFoot.icon.d }}\"></path></svg>"],
    ["<button onClick=\"{{ doPdfC }}\" style=\"height:46px;", "<button onClick=\"{{ docFoot.main.run }}\" style=\"height:46px;"],
    ["<path d=\"M12 4v12m-5-5 5 5 5-5M5 20h14\"></path></svg>Download PDF</button>", "<path d=\"{{ docFoot.main.d }}\"></path></svg>{{ docFoot.main.label }}</button>"],
    // The confirm's button may do something: "Share PDF" / "Download PDF" once the phone has made the PDF (2026-11-09).
    ['<button onClick="{{ confirmBox.close }}" style="width:100%;height:46px;margin-top:6px;border-radius:12px;border:0;background:#111111;color:#FFFFFF;font-size:15px;font-weight:700">OK</button>', '<button onClick="{{ confirmBox.act }}" style="width:100%;height:46px;margin-top:6px;border-radius:12px;border:0;background:#111111;color:#FFFFFF;font-size:15px;font-weight:700">{{ confirmBox.ok }}</button>'],
    // Sales upload no picture of their own: an image section shows the Principal's, with no Upload / Remove (the user, 2026-11-09).
    ['<label style="display:flex;align-items:center;height:36px;padding:0 14px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13px;font-weight:650;color:#1F1F1C;cursor:pointer">Upload image<input type="file" accept="image/*" onChange="{{ xf.onUpload }}" style="display:none"></label>\n      <sc-if value="{{ xf.hasImg }}" hint-placeholder-val="{{ false }}"><button onClick="{{ xf.clear }}" style="height:36px;padding:0 10px;border:0;background:transparent;color:#8A2E1C;font-size:13px;font-weight:650">Remove</button></sc-if>',
     '<sc-if value="{{ xf.canUpload }}" hint-placeholder-val="{{ false }}"><label style="display:flex;align-items:center;height:36px;padding:0 14px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13px;font-weight:650;color:#1F1F1C;cursor:pointer">Upload image<input type="file" accept="image/*" onChange="{{ xf.onUpload }}" style="display:none"></label>\n      <sc-if value="{{ xf.hasImg }}" hint-placeholder-val="{{ false }}"><button onClick="{{ xf.clear }}" style="height:36px;padding:0 10px;border:0;background:transparent;color:#8A2E1C;font-size:13px;font-weight:650">Remove</button></sc-if></sc-if>'],
    // …and a table section's picture cell, the same.
    ['<label title="Upload image" style="display:grid;place-items:center;width:44px;height:44px;border-radius:8px;border:1px dashed #DEDED8;background:#FFFFFF url(\'{{ xvc.img }}\') center/cover no-repeat;color:#111111;font-size:16px;cursor:pointer">{{ xvc.imgEmpty }}<input type="file" accept="image/*" onChange="{{ xvc.onUpload }}" style="display:none"></label>',
     '<label title="{{ xvc.tip }}" style="display:grid;place-items:center;width:44px;height:44px;border-radius:8px;border:1px dashed #DEDED8;background:#FFFFFF url(\'{{ xvc.img }}\') center/cover no-repeat;color:#111111;font-size:16px;cursor:{{ xvc.cursor }}">{{ xvc.imgEmpty }}<sc-if value="{{ xvc.canUpload }}" hint-placeholder-val="{{ false }}"><input type="file" accept="image/*" onChange="{{ xvc.onUpload }}" style="display:none"></sc-if></label>'],
    // Send to CRM chat (the user, 2026-11-17: "press send, 是否可以直接 select from CRM contact" → "这个要"): the PDF into the
    // customer's own chat in the CRM — step 1's customer, else one searched here — or why it cannot go now (Meta's 24 h).
    // Drawn as the confirm box, its search as step 1's CRM results. The customers are listed at once and the list
    // scrolls in the box (the user, 2026-11-17: "除了搜寻，也连接 contact 下拉式 + 搜寻（例如打M，可以看到M的客户）").
    ['    <sc-if value="{{ shareSheet }}" hint-placeholder-val="{{ false }}">\n',
     `    <sc-if value="{{ crmSend }}" hint-placeholder-val="{{ false }}">
      <div onClick="{{ crmSend.close }}" style="position:fixed;inset:0;z-index:220;background:rgba(20,20,18,.4);display:grid;place-items:center;padding:24px;animation:rvFade .15s ease">
        <div onClick="{{ stopProp }}" style="width:min(100%,360px);max-height:calc(100% - 24px);overflow:auto;padding:22px 18px 16px;border-radius:20px;background:#FFFFFF;display:flex;flex-direction:column;gap:10px;box-sizing:border-box">
          <span style="font-family:'Space Grotesk',Manrope,sans-serif;font-size:19px;font-weight:700">{{ crmSend.title }}</span>
          <span style="font-size:13.5px;line-height:1.45;color:#6B6B66">{{ crmSend.sub }}</span>
          <sc-if value="{{ crmSend.pick }}" hint-placeholder-val="{{ false }}">
            <input value="{{ crmSend.q }}" onChange="{{ crmSend.onQ }}" placeholder="Type a name or phone, or pick below" type="search" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck="false" enterKeyHint="search" style="width:100%;height:44px;padding:0 12px;border-radius:12px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:14px;box-sizing:border-box">
            <div style="display:flex;flex-direction:column;gap:1px;max-height:min(44vh,340px);overflow-y:auto;overscroll-behavior:contain;margin:0 -6px;padding:0 6px">
              <sc-for list="{{ crmSend.hits }}" as="ch" hint-placeholder-count="3">
                <button onClick="{{ ch.pick }}" style="display:flex;align-items:center;gap:10px;min-height:48px;padding:6px 10px;border:0;border-radius:10px;background:transparent;text-align:left;color:#1F1F1C" style-hover="background:#F2F2EF">
                  <span style="flex:0 0 32px;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#EEEEEA;font-size:11.5px;font-weight:700">{{ ch.initials }}</span>
                  <span style="flex:1;min-width:0;display:flex;flex-direction:column"><span style="font-size:14px;font-weight:600">{{ ch.name }}</span><span style="font-size:12px;color:#6B6B66">{{ ch.sub }}</span></span>
                </button>
              </sc-for>
              <sc-if value="{{ crmSend.none }}" hint-placeholder-val="{{ false }}"><span style="padding:10px 12px;font-size:13px;color:#6B6B66">{{ crmSend.none }}</span></sc-if>
            </div>
          </sc-if>
          <sc-if value="{{ crmSend.who }}" hint-placeholder-val="{{ false }}">
            <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#F2F2EF">
              <span style="flex:0 0 36px;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:#FFEBD9;color:#D96E0B;font-size:12px;font-weight:700">{{ crmSend.who.initials }}</span>
              <span style="flex:1;min-width:0;display:flex;flex-direction:column"><span style="font-size:14.5px;font-weight:650">{{ crmSend.who.name }}</span><span style="font-size:12px;color:#6B6B66">{{ crmSend.who.sub }}</span></span>
            </div>
          </sc-if>
          <sc-if value="{{ crmSend.note }}" hint-placeholder-val="{{ false }}"><span style="padding:10px 12px;border-radius:12px;background:#FFEBD9;color:#1F1F1C;font-size:13px;line-height:1.45">{{ crmSend.note }}</span></sc-if>
          <sc-if value="{{ crmSend.ok }}" hint-placeholder-val="{{ false }}"><button onClick="{{ crmSend.act }}" style="width:100%;height:46px;margin-top:4px;border-radius:12px;border:0;background:#111111;color:#FFFFFF;font-size:15px;font-weight:700;opacity:{{ crmSend.op }}">{{ crmSend.ok }}</button></sc-if>
          <button onClick="{{ crmSend.close }}" style="width:100%;height:44px;border-radius:12px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:14.5px;font-weight:650">{{ crmSend.closeLabel }}</button>
        </div>
      </div>
    </sc-if>
    <sc-if value="{{ shareSheet }}" hint-placeholder-val="{{ false }}">\n`],
    // a product is found by its card (2026-12-27, the owner: "选择产品项 不太容易看明白，都是白色")
    ["<section data-cat=\"{{ c.anchor }}\" style=\"padding:{{ cz.pad }};border-radius:{{ cz.r }};", "<section data-cat=\"{{ c.anchor }}\" style=\"margin-top:{{ cz.mt }};padding:{{ cz.pad }};border-radius:{{ cz.r }};"],
    ["height:{{ cz.stepH }};border-radius:8px;border:1px solid rgba(20,20,18,.1);background:#FFFFFF\">", "height:{{ cz.stepH }};border-radius:8px;border:1px solid rgba(20,20,18,.1);background:{{ cz.stepBg }}\">"],
    ["<div style=\"flex:1;min-height:0;overflow-y:auto;padding:14px 20px 24px;display:block\">", "<div data-irq-items=\"\" style=\"flex:1;min-height:0;overflow-y:auto;padding:14px 16px 24px;display:block;background:var(--irq-ground)\">"],
    ["<button onClick=\"{{ cl.pick }}\" style=\"display:flex;align-items:center;gap:12px;padding:10px 0;border:0;border-bottom:1px solid rgba(20,20,18,.06);background:transparent;", "<button onClick=\"{{ cl.pick }}\" style=\"display:flex;align-items:center;gap:12px;margin-bottom:8px;padding:10px 12px;border:1px solid #E7E7E2;border-radius:13px;background:#FFFFFF;"],
    ["<button onClick=\"{{ o.pick }}\" style=\"display:flex;align-items:center;gap:12px;padding:10px 0;border:0;border-bottom:1px solid rgba(20,20,18,.06);background:transparent;", "<button onClick=\"{{ o.pick }}\" style=\"display:flex;align-items:center;gap:12px;margin-bottom:8px;padding:10px 12px;border:1px solid {{ o.cardEdge }};border-radius:13px;background:{{ o.cardBg }};"],
    // The Summary's price card keeps its height (the user, 2026-12-28: "加很多品项之后，总价和discount 的column 不见了"): in a full
    // column a card that hides its overflow is squeezed to a line, Total and Discount with it.
    ['<sc-if value="{{ showPrice }}" hint-placeholder-val="{{ false }}">\n            <div style="border:1px solid rgba(20,20,18,.05);', '<sc-if value="{{ showPrice }}" hint-placeholder-val="{{ false }}">\n            <div style="flex-shrink:0;border:1px solid rgba(20,20,18,.05);'],
  ],
  "Quote Settings v4.dc.html": [
    // The Conts SKU under a row's code (written into the generated file by hand until 2026-12-27; a regeneration lost it).
    ["<input value=\"{{ r.code }}\" onChange=\"{{ r.onCode }}\" style=\"width:100%;box-sizing:border-box;height:34px;padding:0 8px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-family:'Chivo Mono',Menlo,monospace;font-size:12.5px;color:#1F1F1C;outline:none\">", "<input value=\"{{ r.code }}\" onChange=\"{{ r.onCode }}\" style=\"width:100%;box-sizing:border-box;height:34px;padding:0 8px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-family:'Chivo Mono',Menlo,monospace;font-size:12.5px;color:#1F1F1C;outline:none\">\n                                        <input value=\"{{ r.sku }}\" onChange=\"{{ r.onSku }}\" aria-label=\"The Conts SKU\" title=\"Its product in The Conts ERP. Convert to Sales Order fills it in.\" placeholder=\"The Conts SKU\" style=\"width:100%;box-sizing:border-box;height:28px;margin-top:4px;padding:0 8px;border-radius:8px;border:1px dashed #DEDED8;background:#FFFFFF;font-family:'Chivo Mono',Menlo,monospace;font-size:11.5px;color:#1F1F1C;outline:none\">"],
    // From CRM's +: a field The Conts' sales order takes, asked in the CRM (the user, 2026-12-28: "这里是不是应该有个加号").
    ["<span style=\"display:flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:14px;background:#EEEEEA;color:#111111;font-size:12px;font-weight:650;white-space:nowrap\"><svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1\"></path></svg>Linked</span>\n              </div>\n              ", "<div style=\"display:flex;align-items:center;gap:8px\"><span style=\"display:flex;align-items:center;gap:6px;height:28px;padding:0 10px;border-radius:14px;background:#EEEEEA;color:#111111;font-size:12px;font-weight:650;white-space:nowrap\"><svg width=\"14\" height=\"14\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\"><path d=\"M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1\"></path></svg>Linked</span><sc-if value=\"{{ ciErp }}\" hint-placeholder-val=\"{{ true }}\"><button onClick=\"{{ ciErpToggle }}\" aria-label=\"Add a field\" title=\"Add a field\" aria-expanded=\"{{ ciErpOpen }}\" style=\"width:36px;height:36px;border-radius:11px;border:0;background:#111111;color:#FFFFFF;display:grid;place-items:center;cursor:pointer\"><svg width=\"18\" height=\"18\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" strokeWidth=\"2\" strokeLinecap=\"round\" strokeLinejoin=\"round\" style=\"transform:{{ ciErpX }};transition:transform .18s\"><path d=\"M12 5v14M5 12h14\"></path></svg></button></sc-if></div>\n              </div>\n              <sc-if value=\"{{ ciErpOpen }}\" hint-placeholder-val=\"{{ false }}\"><div style=\"padding:0 18px 14px\"><p style=\"margin:0 0 8px;font-size:12.5px;color:#6B6B66\">Filled in once in the CRM, then the quote and the sales order take it.</p><div style=\"display:flex;gap:8px;flex-wrap:wrap\"><sc-for list=\"{{ ciErpFields }}\" as=\"ef\" hint-placeholder-count=\"3\"><button onClick=\"{{ ef.pick }}\" style=\"height:36px;padding:0 14px;border-radius:11px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:13px;font-weight:650;opacity:{{ ef.op }};cursor:pointer\">+ {{ ef.label }}</button></sc-for></div></div></sc-if>\n              "],
    // The A4 sample is paper: white whatever the app's look.
    ['<div style="max-width:794px;', '<div data-irq-paper="" style="max-width:794px;'],
    // Tidy up closes on a press outside it or on a choice (the user, 2026-11-25: "点空白处就能收起").
    ["<details style=\"position:relative\">\n              <summary style=\"list-style:none;", "<details open=\"{{ tidyOpen }}\" style=\"position:relative\">\n              <summary onClick=\"{{ tidyToggle }}\" style=\"list-style:none;"],
    ["<div style=\"position:absolute;right:0;top:46px;z-index:20;", "<div onClick=\"{{ tidyClose }}\" style=\"position:fixed;inset:0;z-index:19\"></div><div onClick=\"{{ tidyClose }}\" style=\"position:absolute;right:0;top:46px;z-index:20;"],
    // The list by source (the user, 2026-11-25: "选择条件可以分开？这样我可以分开整理 excel & b2b 的资讯"): a Source dropdown before Category.
    ["<select value=\"{{ kindFilter }}\" onChange=\"{{ onKindFilter }}\" aria-label=\"Category\"", "<select value=\"{{ srcFilter }}\" onChange=\"{{ onSrcFilter }}\" aria-label=\"Source\" style=\"flex:0 1 190px;min-width:150px;height:40px;padding:0 10px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13.5px;color:#1F1F1C\"><sc-for list=\"{{ srcSelOpts }}\" as=\"sf\" hint-placeholder-count=\"3\"><option value=\"{{ sf.v }}\">{{ sf.l }}</option></sc-for></select>\n            <select value=\"{{ kindFilter }}\" onChange=\"{{ onKindFilter }}\" aria-label=\"Category\""],
    // Two sources of items (the user, 2026-11-24: "我们的家私来源分为2样 — 一是 b2b, 第二个是 excel … 只要我打开，那业务的系统就能从中选择"):
    // the b2b row says how many items it has and gets its On / Off; an Excel price list row under it uploads the sheet and has its own.
    ['<span style="font-size:12px;color:#97978F">b2b → bookmark → Send</span>', '<span style="font-size:12px;color:#97978F">b2b · {{ srcs.b2b.count }} · bookmark → Send</span>'],
    ['Paste from website</button>', "Paste from website</button><button onClick=\"{{ srcs.b2b.toggle }}\" title=\"{{ srcs.b2b.title }}\" style=\"display:flex;align-items:center;gap:6px;height:36px;padding:0 4px;border:0;background:transparent;font-size:12.5px;font-weight:600;color:{{ srcs.b2b.ink }};white-space:nowrap\"><span style=\"position:relative;width:30px;height:18px;border-radius:9px;background:{{ srcs.b2b.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.b2b.knob }};width:14px;height:14px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></span>{{ srcs.b2b.label }}</button>"],
    ['<sc-if value="{{ imp.showBox }}"', "<div style=\"display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 10px 10px 16px;border-radius:12px;background:#FFFFFF;border:1px solid #E7E7E2\"><span style=\"flex:0 0 8px;width:8px;height:8px;border-radius:50%;background:#2D5788\"></span><div style=\"flex:1 1 240px;display:flex;flex-direction:column;gap:2px;min-width:0\"><strong style=\"font-size:13.5px;font-weight:650;color:#1F1F1C\">Excel price list · {{ srcs.xl.count }}</strong><span style=\"font-size:12px;color:#97978F\">{{ srcs.xl.sub }}</span></div><div style=\"display:flex;gap:8px;flex-wrap:wrap;align-items:center\"><label style=\"display:flex;align-items:center;height:36px;padding:0 14px;border-radius:9px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:13.5px;font-weight:650;white-space:nowrap;cursor:pointer\">{{ srcs.xl.upLabel }}<input type=\"file\" accept=\".xlsx,.xls\" onChange=\"{{ srcs.xl.onFile }}\" style=\"display:none\"></label><button onClick=\"{{ srcs.xl.toggle }}\" title=\"{{ srcs.xl.title }}\" style=\"display:flex;align-items:center;gap:6px;height:36px;padding:0 4px;border:0;background:transparent;font-size:12.5px;font-weight:600;color:{{ srcs.xl.ink }};white-space:nowrap\"><span style=\"position:relative;width:30px;height:18px;border-radius:9px;background:{{ srcs.xl.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.xl.knob }};width:14px;height:14px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></span>{{ srcs.xl.label }}</button></div></div>\n            <sc-if value=\"{{ imp.showBox }}\""],
    // Manual — items added by hand — is a third source with its own On / Off (the user, 2026-11-25: "手动也加开关").
    // The Airbnb unit item list — a third uploaded source with its own upload and On / Off (the user, 2026-11-29: "他是另外一份价钱表，也是IR的").
    ["{{ srcs.xl.label }}</button></div></div>", "{{ srcs.xl.label }}</button></div></div><div style=\"display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 10px 10px 16px;border-radius:12px;background:#FFFFFF;border:1px solid #E7E7E2\"><span style=\"flex:0 0 8px;width:8px;height:8px;border-radius:50%;background:#B5462F\"></span><div style=\"flex:1 1 240px;display:flex;flex-direction:column;gap:2px;min-width:0\"><strong style=\"font-size:13.5px;font-weight:650;color:#1F1F1C\">Airbnb list · {{ srcs.ab.count }}</strong><span style=\"font-size:12px;color:#97978F\">{{ srcs.ab.sub }}</span></div><div style=\"display:flex;gap:8px;flex-wrap:wrap;align-items:center\"><label style=\"display:flex;align-items:center;height:36px;padding:0 14px;border-radius:9px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:13.5px;font-weight:650;white-space:nowrap;cursor:pointer\">{{ srcs.ab.upLabel }}<input type=\"file\" accept=\".xlsx,.xls\" onChange=\"{{ srcs.ab.onFile }}\" style=\"display:none\"></label><button onClick=\"{{ srcs.ab.toggle }}\" title=\"{{ srcs.ab.title }}\" style=\"display:flex;align-items:center;gap:6px;height:36px;padding:0 4px;border:0;background:transparent;font-size:12.5px;font-weight:600;color:{{ srcs.ab.ink }};white-space:nowrap\"><span style=\"position:relative;width:30px;height:18px;border-radius:9px;background:{{ srcs.ab.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.ab.knob }};width:14px;height:14px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></span>{{ srcs.ab.label }}</button></div></div><div style=\"display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 10px 10px 16px;border-radius:12px;background:#FFFFFF;border:1px solid #E7E7E2\"><span style=\"flex:0 0 8px;width:8px;height:8px;border-radius:50%;background:#97978F\"></span><div style=\"flex:1 1 240px;display:flex;flex-direction:column;gap:2px;min-width:0\"><strong style=\"font-size:13.5px;font-weight:650;color:#1F1F1C\">Manual · {{ srcs.man.count }}</strong><span style=\"font-size:12px;color:#97978F\">Items added by hand here (+ Add item), not from b2b or the Excel</span></div><button onClick=\"{{ srcs.man.toggle }}\" title=\"{{ srcs.man.title }}\" style=\"display:flex;align-items:center;gap:6px;height:36px;padding:0 4px;border:0;background:transparent;font-size:12.5px;font-weight:600;color:{{ srcs.man.ink }};white-space:nowrap\"><span style=\"position:relative;width:30px;height:18px;border-radius:9px;background:{{ srcs.man.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.man.knob }};width:14px;height:14px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></span>{{ srcs.man.label }}</button></div>"],
    // No "Package saving" on the quotation, so none in the A4 sample (the user, 2026-11-11: "就不需要了 … 总数对就可以了").
    ['<div style="display:flex;gap:24px"><span contentEditable="true" suppressContentEditableWarning="{{ true }}" onBlur="{{ b.onSaving }}">{{ b.labels.saving }}</span><span style="min-width:110px;text-align:right">-1,357.00</span></div>\n                        ', ''],
    ["position:relative;height:100vh;width:100%;display:flex", "position:relative;height:{{ rootH }};width:100%;display:flex"],
    ['\n  <aside style="flex:0 0 240px', '\n  <sc-if value="{{ deskAside }}"><aside style="flex:0 0 240px'],
    ["    </div>\n  </aside>\n", "    </div>\n  </aside></sc-if>\n"],
    // The app's own top bar stands where the prototype drew a stand-in with its sample Principal's initials.
    ['<header style="flex:0 0 60px;height:60px;display:flex;align-items:center;gap:16px;padding:0 28px;background:#FFFFFF', '<header style="flex:0 0 60px;height:60px;display:{{ hdrDisplay }};align-items:center;gap:16px;padding:0 28px;background:#FFFFFF'],
    ['font-size:12px;font-weight:700">TS</span>\n    </header>', 'font-size:12px;font-weight:700">{{ userInitials }}</span>\n    </header>'],
    // A catalogue item's photo can be the Principal's own: an item b2b does not have, has none (the user, 2026-11-06).
    ['<span style="padding:6px 6px 6px 0"><span style="display:grid;place-items:center;width:44px;height:40px;border-radius:9px;background:#EEEEEA url(\'{{ r.img }}\') center/cover no-repeat;font-size:10px;font-weight:700;color:#111111">{{ r.initials }}</span></span>', '<label title="Add or change the photo" style="padding:6px 6px 6px 0;cursor:pointer"><span style="display:grid;place-items:center;width:44px;height:40px;border-radius:9px;background:#EEEEEA url(\'{{ r.img }}\') center/cover no-repeat;font-size:10px;font-weight:700;color:#111111">{{ r.initials }}</span><input type="file" accept="image/*" onChange="{{ r.onImg }}" style="display:none"></label>'],
    // A room type's category says which side of the quote it stands on (the user, 2026-11-06).
    ['<span style="font-size:12px;color:#6B6B66">{{ c.count }}</span>', '<span style="font-size:12px;color:#6B6B66">{{ c.count }}</span><select value="{{ c.section }}" onChange="{{ c.onSection }}" aria-label="Furniture or services" style="height:28px;padding:0 6px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-size:12px;font-weight:600;color:#1F1F1C"><sc-for list="{{ sectionOpts }}" as="so" hint-placeholder-count="2"><option value="{{ so.v }}">{{ so.l }}</option></sc-for></select>'],
    // A column's width dragged at its head's right edge in the A4 sample (the user, 2026-11-09: "可以让我直接在预览中调整宽度，输入数字看不懂").
    ["<sc-for list=\"{{ tableHead }}\" as=\"th\" hint-placeholder-count=\"5\"><span contentEditable=\"true\" suppressContentEditableWarning=\"{{ true }}\" onBlur=\"{{ th.onBlur }}\" style=\"text-align:{{ th.align }}\">{{ th.label }}</span></sc-for>", "<sc-for list=\"{{ tableHead }}\" as=\"th\" hint-placeholder-count=\"5\"><span style=\"position:relative;min-width:0;text-align:{{ th.align }}\"><span contentEditable=\"true\" suppressContentEditableWarning=\"{{ true }}\" onBlur=\"{{ th.onBlur }}\" style=\"display:block\">{{ th.label }}</span><span onPointerDown=\"{{ th.grab }}\" title=\"Drag to change the width\" style=\"position:absolute;top:-6px;bottom:-6px;right:-8px;width:8px;cursor:col-resize;touch-action:none;z-index:3;display:{{ th.handle }};background:{{ th.handleBg }}\" style-hover=\"background:rgba(245,135,31,.35)\"></span></span></sc-for>"],
    // Each column's width, % of the table (the user, 2026-11-09: "我是否可以更改的左右间距呢？感觉item 隔了很远才到qty").
    ["<input value=\"{{ cl.label }}\" onChange=\"{{ cl.onLabel }}\" style=\"flex:1;min-width:0;height:40px;padding:0 12px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:14px;color:#1F1F1C;outline:none\">", "<input value=\"{{ cl.label }}\" onChange=\"{{ cl.onLabel }}\" style=\"flex:1;min-width:0;height:40px;padding:0 12px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;font-size:14px;color:#1F1F1C;outline:none\"><label title=\"Column width, % of the table. Empty: shares what is left\" style=\"flex:0 0 76px;display:flex;align-items:center;gap:4px;height:40px;padding:0 10px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;box-sizing:border-box\"><input value=\"{{ cl.w }}\" onChange=\"{{ cl.onW }}\" placeholder=\"auto\" inputMode=\"numeric\" aria-label=\"Column width\" style=\"flex:1;min-width:0;width:100%;border:0;outline:0;background:transparent;font-size:13px;font-weight:600;color:#1F1F1C;text-align:right;padding:0\"><span style=\"font-size:12px;color:#97978F\">%</span></label>"],
    // The Item table's Photo size and Code / colour text, drawn as the Spacer's Height (the user, 2026-11-09: "图片能不能大一点 … 只针对code/ colour 这边的资讯缩小文字", then "改在quote setting").
    ["                    <sc-if value=\"{{ sel.isSpacer }}\" hint-placeholder-val=\"{{ false }}\">\n                      <div style=\"display:flex;align-items:center;justify-content:space-between;gap:12px\"><span style=\"font-size:13px;font-weight:650;color:#1F1F1C\">Height</span><div style=\"display:grid;grid-template-columns:34px 56px 34px;align-items:center;height:38px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF\"><button aria-label=\"Smaller\" onClick=\"{{ sel.smaller }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">−</button><span style=\"text-align:center;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums\">{{ sel.spaceText }}</span><button aria-label=\"Bigger\" onClick=\"{{ sel.bigger }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">+</button></div></div>\n                    </sc-if>", "                    <sc-if value=\"{{ sel.isSpacer }}\" hint-placeholder-val=\"{{ false }}\">\n                      <div style=\"display:flex;align-items:center;justify-content:space-between;gap:12px\"><span style=\"font-size:13px;font-weight:650;color:#1F1F1C\">Height</span><div style=\"display:grid;grid-template-columns:34px 56px 34px;align-items:center;height:38px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF\"><button aria-label=\"Smaller\" onClick=\"{{ sel.smaller }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">−</button><span style=\"text-align:center;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums\">{{ sel.spaceText }}</span><button aria-label=\"Bigger\" onClick=\"{{ sel.bigger }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">+</button></div></div>\n                    </sc-if>\n                    <sc-if value=\"{{ sel.tbl }}\" hint-placeholder-val=\"{{ false }}\"><div style=\"display:flex;flex-direction:column;gap:10px\"><sc-if value=\"{{ sel.tbl.hasPhoto }}\" hint-placeholder-val=\"{{ false }}\"><div style=\"display:flex;align-items:center;justify-content:space-between;gap:12px\"><span style=\"font-size:13px;font-weight:650;color:#1F1F1C\">Photo size</span><div style=\"display:grid;grid-template-columns:34px 56px 34px;align-items:center;height:38px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF\"><button aria-label=\"Smaller\" onClick=\"{{ sel.tbl.phDn }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">−</button><span style=\"text-align:center;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums\">{{ sel.tbl.phText }}</span><button aria-label=\"Bigger\" onClick=\"{{ sel.tbl.phUp }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">+</button></div></div></sc-if><sc-if value=\"{{ sel.tbl.hasCode }}\" hint-placeholder-val=\"{{ false }}\"><div style=\"display:flex;align-items:center;justify-content:space-between;gap:12px\"><span style=\"font-size:13px;font-weight:650;color:#1F1F1C\">Code / colour text</span><div style=\"display:grid;grid-template-columns:34px 56px 34px;align-items:center;height:38px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF\"><button aria-label=\"Smaller\" onClick=\"{{ sel.tbl.cdDn }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">−</button><span style=\"text-align:center;font-size:13.5px;font-weight:650;font-variant-numeric:tabular-nums\">{{ sel.tbl.cdText }}</span><button aria-label=\"Bigger\" onClick=\"{{ sel.tbl.cdUp }}\" style=\"height:36px;border:0;background:transparent;color:#111111;font-size:17px;padding:0\">+</button></div></div></sc-if></div></sc-if>"],
    // The A4 sample's photo follows Photo size (at the sample's scale), CODE/COLOUR its text size.
    ["display:block;width:40px;height:40px;margin:0 auto;border-radius:2px", "display:block;width:{{ ce.ph }};height:{{ ce.ph }};margin:0 auto;border-radius:2px"],
    ["font-variant-numeric:tabular-nums;color:{{ ce.ink }};font-style:{{ ce.fs }}\">", "font-variant-numeric:tabular-nums;color:{{ ce.ink }};font-style:{{ ce.fs }};font-size:{{ ce.fz }}\">"],
    // Quote settings › Categories › Sections: the quote's Customize tabs (the user, 2026-11-09: "新增电器；是否可以在哪个位置可以让我control加什么类型").
    ["+ Add category</button>\n            </div></div>\n          </div>", "+ Add category</button>\n            </div></div>\n          </div>\n          <div style=\"margin-top:14px\"><div style=\"border-radius:16px;border:1px solid #E7E7E2;overflow:auto;background:#FFFFFF\">\n            <div style=\"padding:14px 14px 10px\"><span style=\"font-size:14px;font-weight:700;color:#1F1F1C\">Sections</span><span style=\"font-size:13px;color:#6B6B66\"> · the tabs of the quote's Customize step</span></div>\n            <div style=\"min-width:620px;display:grid;grid-template-columns:minmax(0,1fr) 220px 140px 64px 36px;height:38px;align-items:center;background:#F0F0ED;border-top:1px solid #E7E7E2;border-bottom:1px solid #E7E7E2;font-size:11.5px;font-weight:700;letter-spacing:.07em;color:#6B6B66\"><span style=\"padding:0 14px\">NAME</span><span style=\"padding:0 8px\">ITEMS ARE</span><span style=\"padding:0 8px\">USED BY</span><span></span><span></span></div>\n            <sc-for list=\"{{ sectionRows }}\" as=\"sr\" hint-placeholder-count=\"3\">\n              <div style=\"min-width:620px;display:grid;grid-template-columns:minmax(0,1fr) 220px 140px 64px 36px;align-items:center;border-bottom:1px solid #EEEEEA\">\n                <span style=\"padding:6px 4px 6px 10px\"><input value=\"{{ sr.label }}\" onChange=\"{{ sr.onLabel }}\" style=\"width:100%;box-sizing:border-box;height:34px;padding:0 8px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13.5px;color:#1F1F1C;outline:none\"></span>\n                <span style=\"padding:6px 4px\"><select value=\"{{ sr.kind }}\" onChange=\"{{ sr.onKind }}\" style=\"width:100%;box-sizing:border-box;height:34px;padding:0 8px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13.5px;color:#1F1F1C;outline:none\"><option value=\"goods\">Products (change item)</option><option value=\"list\">List (services)</option></select></span>\n                <span style=\"padding:0 8px;font-size:12.5px;color:#6B6B66\">{{ sr.used }}</span>\n                <span style=\"display:flex;gap:2px\"><button aria-label=\"Move up\" onClick=\"{{ sr.up }}\" style=\"width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:#6B6B66;padding:0;opacity:{{ sr.upOp }}\">↑</button><button aria-label=\"Move down\" onClick=\"{{ sr.down }}\" style=\"width:28px;height:28px;border:0;border-radius:8px;background:transparent;color:#6B6B66;padding:0;opacity:{{ sr.downOp }}\">↓</button></span>\n                <button aria-label=\"Delete section\" title=\"{{ sr.delTip }}\" onClick=\"{{ sr.remove }}\" style=\"width:30px;height:30px;border:0;border-radius:8px;background:transparent;color:{{ sr.delInk }};padding:0;font-size:16px;opacity:{{ sr.delOp }}\">×</button>\n              </div>\n            </sc-for>\n            <div style=\"display:flex;gap:8px;padding:10px 14px;background:#F2F2EF\">\n              <input value=\"{{ newSection }}\" onChange=\"{{ onNewSection }}\" placeholder=\"New section, e.g. Electrical\" style=\"flex:0 1 260px;height:34px;padding:0 10px;border-radius:8px;border:1px solid #DEDED8;background:#FFFFFF;font-size:13.5px;color:#1F1F1C;outline:none\">\n              <button onClick=\"{{ addSection }}\" style=\"height:34px;padding:0 12px;border-radius:9px;border:1px solid #DEDED8;background:#FFFFFF;color:#111111;font-size:13px;font-weight:650\">+ Add section</button>\n            </div></div>\n          </div>"],
    // Classic | Build in beside a room type's title: open the other version, or add it (the user, 2026-11-09).
    ['<span style="font-size:13px;color:#6B6B66">{{ ed.sub }}</span>', '<span style="font-size:13px;color:#6B6B66">{{ ed.sub }}</span><div style="align-self:center;display:flex;gap:2px;padding:3px;border-radius:11px;background:#EEEEEA"><sc-for list="{{ ed.vers }}" as="vt" hint-placeholder-count="2"><button onClick="{{ vt.pick }}" title="{{ vt.tip }}" style="height:28px;padding:0 12px;border:0;border-radius:8px;background:{{ vt.bg }};color:{{ vt.ink }};box-shadow:{{ vt.shadow }};font-size:12.5px;font-weight:650;white-space:nowrap;cursor:pointer">{{ vt.label }}</button></sc-for></div>'],
    // The Catalogue's column heads sort it (the user, 2026-11-06).
    ['<span style="padding:0 8px">CODE</span><span style="padding:0 8px">NAME</span><span style="padding:0 8px">CATEGORY</span><span style="padding:0 8px;text-align:right">PRICE (RM)</span><span style="padding:0 8px"></span><span style="padding:0 8px">SHOW</span>', '<span onClick="{{ catSortH.code.go }}" title="Sort by code" style="padding:0 8px;cursor:pointer;user-select:none">CODE{{ catSortH.code.mark }}</span><span onClick="{{ catSortH.name.go }}" title="Sort by name" style="padding:0 8px;cursor:pointer;user-select:none">NAME{{ catSortH.name.mark }}</span><span onClick="{{ catSortH.kind.go }}" title="Sort by category" style="padding:0 8px;cursor:pointer;user-select:none">CATEGORY{{ catSortH.kind.mark }}</span><span onClick="{{ catSortH.cost.go }}" title="Sort by price" style="padding:0 8px;text-align:right;cursor:pointer;user-select:none">PRICE (RM){{ catSortH.cost.mark }}</span><span style="padding:0 8px"></span><span onClick="{{ catSortH.show.go }}" title="Sort by show" style="padding:0 8px;cursor:pointer;user-select:none">SHOW{{ catSortH.show.mark }}</span>'],
  ],
  "Quote Settings Mobile.dc.html": [
    // A room type's category keeps its height however many there are (as the quote's Summary, 2026-12-28).
    ['<div style="border-radius:12px;border:1px solid #E7E7E2;overflow:hidden">', '<div style="flex-shrink:0;border-radius:12px;border:1px solid #E7E7E2;overflow:hidden">'],
    // The Catalogue is the Master list (2026-11-25).
    ["placeholder=\"Search Catalogue\"", "placeholder=\"Search Master list\""],
    // By source on a phone too (2026-11-25): All sources · b2b · Excel price list, over the category chips.
    ["<div style=\"display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px\">\n        <sc-for list=\"{{ kindChips }}\"", "<div style=\"display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px\"><sc-for list=\"{{ srcChips }}\" as=\"sc\"><button onClick=\"{{ sc.pick }}\" style=\"flex:0 0 auto;height:34px;padding:0 13px;border-radius:17px;border:1px solid {{ sc.border }};background:{{ sc.bg }};color:{{ sc.ink }};font-size:13px;font-weight:650;white-space:nowrap\">{{ sc.label }}</button></sc-for></div>\n      <div style=\"display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px\">\n        <sc-for list=\"{{ kindChips }}\""],
    // The two sources on a phone too (the user, 2026-11-24: "手机版记得也要做"): b2b's On / Off, the Excel price list's upload and On / Off.
    ["<sc-if value=\"{{ tabCat }}\" hint-placeholder-val=\"{{ false }}\">\n      <label", "<sc-if value=\"{{ tabCat }}\" hint-placeholder-val=\"{{ false }}\">\n      <div style=\"border-radius:16px;background:#FFFFFF;overflow:hidden;box-shadow:0 1px 2px rgba(20,20,18,.05)\"><div style=\"display:flex;align-items:center;gap:12px;padding:12px 12px 12px 14px;border-bottom:1px solid #F2F2EF\"><span style=\"flex:1;min-width:0;display:flex;flex-direction:column;gap:2px\"><span style=\"font-size:14px;font-weight:650;color:#1F1F1C\">b2b</span><span style=\"font-size:12px;color:#97978F\">{{ srcs.b2b.count }}</span></span><button onClick=\"{{ srcs.b2b.toggle }}\" aria-label=\"Show in IR Quote\" style=\"flex:0 0 38px;position:relative;width:38px;height:22px;border-radius:11px;border:0;padding:0;background:{{ srcs.b2b.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.b2b.knob }};width:18px;height:18px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></button></div><div style=\"display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px\"><span style=\"flex:1;min-width:0;display:flex;flex-direction:column;gap:2px\"><span style=\"font-size:14px;font-weight:650;color:#1F1F1C\">Excel price list · {{ srcs.xl.count }}</span><span style=\"font-size:12px;color:#97978F;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\">{{ srcs.xl.sub }}</span></span><label style=\"flex:0 0 auto;display:flex;align-items:center;height:34px;padding:0 12px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:13px;font-weight:650\">{{ srcs.xl.upLabel }}<input type=\"file\" accept=\".xlsx,.xls\" onChange=\"{{ srcs.xl.onFile }}\" style=\"display:none\"></label><button onClick=\"{{ srcs.xl.toggle }}\" aria-label=\"Show in IR Quote\" style=\"flex:0 0 38px;position:relative;width:38px;height:22px;border-radius:11px;border:0;padding:0;background:{{ srcs.xl.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.xl.knob }};width:18px;height:18px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></button></div></div><sc-if value=\"{{ catMsg }}\" hint-placeholder-val=\"{{ false }}\"><p style=\"margin:0;padding:0 2px;font-size:12.5px;line-height:1.4;color:{{ catMsgInk }}\">{{ catMsg }}</p></sc-if>\n      <label"],
    // Manual — items added by hand — is a third source with its own On / Off (the user, 2026-11-25: "手动也加开关").
    // The Airbnb list on a phone too (2026-11-29): its upload and On / Off, between the Excel row and Manual.
    ["</button></div></div><sc-if value=\"{{ catMsg }}\"", "</button></div><div style=\"display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;border-top:1px solid #F2F2EF\"><span style=\"flex:1;min-width:0;display:flex;flex-direction:column;gap:2px\"><span style=\"font-size:14px;font-weight:650;color:#1F1F1C\">Airbnb list · {{ srcs.ab.count }}</span><span style=\"font-size:12px;color:#97978F;overflow:hidden;text-overflow:ellipsis;white-space:nowrap\">{{ srcs.ab.sub }}</span></span><label style=\"flex:0 0 auto;display:flex;align-items:center;height:34px;padding:0 12px;border-radius:10px;border:1px solid #DEDED8;background:#FFFFFF;color:#1F1F1C;font-size:13px;font-weight:650\">{{ srcs.ab.upLabel }}<input type=\"file\" accept=\".xlsx,.xls\" onChange=\"{{ srcs.ab.onFile }}\" style=\"display:none\"></label><button onClick=\"{{ srcs.ab.toggle }}\" aria-label=\"Show in IR Quote\" style=\"flex:0 0 38px;position:relative;width:38px;height:22px;border-radius:11px;border:0;padding:0;background:{{ srcs.ab.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.ab.knob }};width:18px;height:18px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></button></div><div style=\"display:flex;align-items:center;gap:12px;padding:12px 12px 12px 14px;border-top:1px solid #F2F2EF\"><span style=\"flex:1;min-width:0;display:flex;flex-direction:column;gap:2px\"><span style=\"font-size:14px;font-weight:650;color:#1F1F1C\">Manual</span><span style=\"font-size:12px;color:#97978F\">{{ srcs.man.count }} · added by hand</span></span><button onClick=\"{{ srcs.man.toggle }}\" aria-label=\"Show in IR Quote\" style=\"flex:0 0 38px;position:relative;width:38px;height:22px;border-radius:11px;border:0;padding:0;background:{{ srcs.man.track }}\"><span style=\"position:absolute;top:2px;left:{{ srcs.man.knob }};width:18px;height:18px;border-radius:50%;background:#FFFFFF;box-shadow:0 1px 2px rgba(0,0,0,.2)\"></span></button></div></div><sc-if value=\"{{ catMsg }}\""],
    ['<a href="#" aria-label="Back to Profile"', '<a href="#" onClick="{{ back }}" aria-label="Back to Profile"'],
  ],
};

// ── the runtime's encoding (support.js › encode.ts) ──
const CAMEL_ATTR = "sc-camel-";
const RAW_WRAP = { select: "sc-raw-select", table: "sc-raw-table", tbody: "sc-raw-tbody", thead: "sc-raw-thead", tfoot: "sc-raw-tfoot", tr: "sc-raw-tr", td: "sc-raw-td", th: "sc-raw-th", caption: "sc-raw-caption" };
const RAW_UNWRAP = Object.fromEntries(Object.entries(RAW_WRAP).map(([k, v]) => [v, k]));
const EVENT_MAP = Object.fromEntries("Click Change Input Submit KeyDown KeyUp KeyPress MouseDown MouseUp MouseEnter MouseLeave Focus Blur DoubleClick ContextMenu MouseMove MouseOver MouseOut PointerDown PointerUp PointerMove PointerEnter PointerLeave PointerCancel PointerOver PointerOut GotPointerCapture LostPointerCapture TouchStart TouchEnd TouchMove TouchCancel DragStart DragEnd DragEnter DragLeave DragOver Drop Paste AnimationStart AnimationEnd AnimationIteration TransitionEnd".split(" ").map(e => ["on" + e.toLowerCase(), "on" + e]));
const ATTRS = `(?:[^>"']|"[^"]*"|'[^']*')*`;
const kebabToCamel = s => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
function encodeCase(html) {
  html = html.replace(new RegExp("<(x-import|dc-import)(" + ATTRS + ")/>", "gi"), (_, t, a) => "<" + t + a + "></" + t + ">");
  html = html.replace(/<helmet(\s|>)/gi, "<sc-helmet$1").replace(/<\/helmet\s*>/gi, "</sc-helmet>");
  html = html.replace(/(\s)([a-z]+[A-Z][A-Za-z0-9]*)(\s*=)/g, (_, sp, name, eq) => sp + CAMEL_ATTR + name.replace(/[A-Z]/g, c => "-" + c.toLowerCase()) + eq);
  for (const [real, alias] of Object.entries(RAW_WRAP)) html = html.replace(new RegExp("(</?)" + real + "(?=[\\s>])", "gi"), "$1" + alias);
  return html;
}

// ── colours and faces ──
const colours = new Map(); // hex(lower, 6/8 digits) → var name
function hexVar(hex) {
  let h = hex.slice(1).toLowerCase();
  if (h.length === 3 || h.length === 4) h = [...h].map(c => c + c).join("");
  const name = `--irq-c-${h}`;
  colours.set(h, name);
  return `var(${name})`;
}
const FACE = [
  [/'Space Grotesk'|"Space Grotesk"/g, "var(--font-space-grotesk)"],
  [/\bManrope\b/g, "var(--font-manrope)"],
  [/'Chivo Mono'/g, "var(--font-mono)"],
  [/(font-family:\s*)Inter\b/g, "$1var(--font-sans)"],
];
// White lettering is a token of its own (2026-12-27, IR'S OWN LOOK): by night the cards' white turns dark and the lettering
// on a filled button must not follow it. Lettering over a see-through black (a photo's caption) stays white.
const onWhite = css => (/background[^;]*rgba\((?:0,0,0|20,20,18)/.test(css) ? css.replace(/((?:^|[;\s])color:\s*)#(?:FFFFFF|FFF)\b/gi, "$1white")
  : css.replace(/((?:^|[;\s])color:\s*)#(?:FFFFFF|FFF)\b/gi, "$1var(--irq-on)"));
// The main buttons (black, 42 px or taller, a word on them) are the look's accent and a pill; a field stands off its card;
// a hairline drawn as a see-through black is light by night.
const cta = css => (/background:\s*#111111/i.test(css) && /(?:^|[;\s])color:\s*#FFFFFF/i.test(css) && /height:\s*(?:4[2-9]|5\d)px/.test(css) && !/text-align/.test(css)
  ? css.replace(/background:\s*#111111/i, "background:var(--irq-cta)").replace(/border-radius:\s*\d+px/, "border-radius:999px") : css);
const field = css => (/border:1px solid rgba\(20,20,18,\.12\)/.test(css) ? css.replace(/background:\s*#FFFFFF/i, "background:var(--irq-field)") : css);
const edge = css => css.replace(/((?:border[a-z-]*:|inset )[^;,]*rgba\()20,20,18/g, "$1var(--irq-edge)");
// Dark lettering on the prototype's orange: the look's own accent may want white (Steel's blue) or dark (Midnight's gold).
const onAccent = css => (/background:\s*#F5871F/i.test(css) ? css.replace(/((?:^|[;\s])color:\s*)#(?:111111|1F1F1C)\b/gi, "$1var(--irq-on)") : css);
// Glass (2026-12-27): the page's ground is the look's light, a card (white, 14 px round or more, not floating) see-through.
const glass = css => /width:min\(100%|position:\s*(?:absolute|fixed|sticky)/.test(css) || !/border-radius:\s*(?:1[4-9]|2\d)px(?![\s\d])/.test(css) ? css : css.replace(/background:\s*#FFFFFF/i, "background:var(--irq-card)");
const ground = css => (/box-shadow:inset 0 -1px 0 #E7E7E2/i.test(css) ? css.replace(/background:\s*#FFFFFF/i, "background:var(--irq-bar)") : /(?:position:relative;height:\{\{|z-index:25;overflow-y:auto|min-width:0;overflow-y:auto;overflow-x:hidden)/.test(css) ? css.replace(/background:\s*#F7F7F5/i, "background:var(--irq-page)") : css);
function restyle(css) {
  let out = onWhite(onAccent(edge(field(cta(ground(glass(css))))))).replace(/rgba\(255,255,255,(\.[89]\d?)\)/g, "rgba(var(--irq-glass),$1)").replace(/#[0-9A-Fa-f]{3,8}\b/g, m => ([4, 5, 7, 9].includes(m.length) ? hexVar(m) : m));
  for (const [re, to] of FACE) out = out.replace(re, to);
  return out;
}

// ── pseudo classes (style-hover / style-focus …) → one stylesheet ──
const pseudo = new Map(); // key → class
function importantify(css) {
  return css.split(";").map(d => d.trim()).filter(Boolean).map(d => (/!important\s*$/.test(d) ? d : d + " !important")).join(";");
}
function pseudoClass(kind, css) {
  const k = kind + "|" + css;
  if (!pseudo.has(k)) pseudo.set(k, { cls: "irq-p" + pseudo.size.toString(36), kind, css: restyle(css) });
  return pseudo.get(k).cls;
}

// ── expressions (support.js › resolve) → JS ──
function expr(src, scope) {
  const e = String(src).trim();
  if (!e) return "undefined";
  if (e[0] === "(" && e.endsWith(")") && wrapsWhole(e)) return expr(e.slice(1, -1), scope);
  const eq = topEquality(e);
  if (eq) return `(${expr(e.slice(0, eq.index), scope)} ${eq.op === "==" ? "==" : eq.op === "!=" ? "!=" : eq.op} ${expr(e.slice(eq.index + eq.op.length), scope)})`;
  if (e[0] === "!") return `!(${expr(e.slice(1), scope)})`;
  if (["true", "false", "null", "undefined"].includes(e)) return e;
  if (/^-?\d+(\.\d+)?$/.test(e)) return e;
  if (e.length >= 2 && (e[0] === '"' || e[0] === "'") && e.endsWith(e[0])) return JSON.stringify(e.slice(1, -1));
  const m = e.match(/^[A-Za-z_$][\w$]*/);
  if (!m) throw new Error("Unparsed expression: " + e);
  let out = scope.has(m[0]) ? scope.get(m[0]) : `v[${JSON.stringify(m[0])}]`;
  let i = m[0].length;
  while (i < e.length) {
    if (e[i] === ".") { const n = e.slice(i + 1).match(/^[A-Za-z_$][\w$]*|^\d+/); out += `?.[${JSON.stringify(n[0])}]`; i += 1 + n[0].length; }
    else if (e[i] === "[") { let d = 1, j = i + 1; while (j < e.length && d) { if (e[j] === "[") d++; else if (e[j] === "]") d--; j++; } out += `?.[${expr(e.slice(i + 1, j - 1), scope)}]`; i = j; }
    else throw new Error("Unparsed expression: " + e);
  }
  return out;
}
function wrapsWhole(e) { let d = 0; for (let i = 0; i < e.length - 1; i++) { if (e[i] === "(") d++; else if (e[i] === ")") { d--; if (!d) return false; } } return true; }
function topEquality(e) {
  let d = 0;
  for (let i = 0; i < e.length; i++) {
    const c = e[i];
    if (c === "[" || c === "(") d++; else if (c === "]" || c === ")") d--;
    else if (!d && (c === "=" || c === "!") && e[i + 1] === "=") {
      if (i > 0 && (e[i - 1] === "=" || e[i - 1] === "!")) continue;
      if (!e.slice(0, i).trim()) continue;
      return { index: i, op: e[i + 2] === "=" ? c + "==" : c + "=" };
    }
  }
  return null;
}
const HOLE = /\{\{([\s\S]+?)\}\}/g;
const whole = raw => raw.match(/^\s*\{\{([\s\S]+?)\}\}\s*$/);
const attrExpr = (raw, scope) => (whole(raw) ? expr(whole(raw)[1], scope) : raw.includes("{{") ? interp(raw, scope) : JSON.stringify(raw));
function interp(raw, scope, fix = s => s) {
  const parts = raw.split(HOLE);
  return "`" + parts.map((p, i) => (i & 1 ? "${dcS(" + expr(p, scope) + ")}" : fix(p).replace(/[`\\]/g, "\\$&").replace(/\$\{/g, "\\${"))).join("") + "`";
}
function cssToObj(css) {
  const o = {};
  for (const decl of css.split(";")) {
    const i = decl.indexOf(":");
    if (i < 0) continue;
    const prop = decl.slice(0, i).trim();
    o[prop.startsWith("--") ? prop : kebabToCamel(prop)] = decl.slice(i + 1).trim();
  }
  return o;
}

// ── the walk ──
let loopN = 0;
function walkChildren(node, scope, ind) {
  return [...node.childNodes].map(c => walk(c, scope, ind)).filter(x => x != null);
}
function walk(node, scope, ind) {
  if (node.nodeType === 3) {
    const txt = node.nodeValue ?? "";
    if (!txt.includes("{{")) {
      if (!txt.trim() && !txt.includes(" ")) return null;
      return `{${JSON.stringify(txt)}}`;
    }
    return txt.split(HOLE).map((p, i) => (i & 1 ? `{dcText(${expr(p, scope)})}` : p ? `{${JSON.stringify(p)}}` : "")).join("");
  }
  if (node.nodeType !== 1) return null;
  const tag = node.tagName.toLowerCase();
  const pad = "  ".repeat(ind);
  if (tag === "sc-helmet") return null; // fonts and globals: ir-quote.css
  if (tag === "sc-if") {
    const kids = walkChildren(node, scope, ind + 1);
    return `{(${attrExpr(node.getAttribute("value") || "", scope)}) ? (<>\n${kids.map(k => pad + "  " + k).join("\n")}\n${pad}</>) : null}`;
  }
  if (tag === "sc-for") {
    const as = node.getAttribute("as") || "item";
    const id = `L_${as}_${(loopN++).toString(36)}`;
    const sub = new Map(scope); sub.set(as, id);
    const kids = walkChildren(node, sub, ind + 2);
    return `{dcList(${attrExpr(node.getAttribute("list") || "", scope)}).map((${id}, ${id}_i) => (\n${pad}  <Fragment key={${id}_i}>\n${kids.map(k => pad + "    " + k).join("\n")}\n${pad}  </Fragment>\n${pad}))}`;
  }
  if (tag === "dc-import") {
    const name = node.getAttribute("name");
    const props = [];
    for (const { name: an, value } of [...node.attributes]) {
      if (["name", "data-dc-tpl"].includes(an) || an.startsWith("hint-")) continue;
      let key = an.startsWith(CAMEL_ATTR) ? kebabToCamel(an.slice(CAMEL_ATTR.length)) : an;
      if (key === "style") { props.push(`hostStyle={dcCss(${interp(value, scope, restyle)})}`); continue; }
      key = kebabToCamel(key);
      const w = whole(value);
      props.push(`${key}={${w ? expr(w[1], scope) : interp(value, scope)}}`);
    }
    return `<C.${name} ${props.join(" ")} />`;
  }
  const real = RAW_UNWRAP[tag] || tag;
  const attrs = [];
  const classes = [];
  let classExpr = null;
  let styleObj = null, styleDyn = null;
  const paint = {};
  for (const { name: an, value } of [...node.attributes]) {
    if (an === "data-dc-tpl" || an.startsWith("hint-")) continue;
    let key = an.startsWith(CAMEL_ATTR) ? kebabToCamel(an.slice(CAMEL_ATTR.length)) : an;
    if (key.startsWith("style-")) {
      if (value.includes("{{")) throw new Error("A pseudo style with a hole: " + value);
      classes.push(pseudoClass(key.slice(6), value));
      continue;
    }
    if (key === "class") { classExpr = whole(value) ? expr(whole(value)[1], scope) : value.includes("{{") ? interp(value, scope) : JSON.stringify(value); continue; }
    if (key === "for") key = "htmlFor";
    else if (key.startsWith("on")) key = EVENT_MAP[key.toLowerCase()] || "on" + key[2].toUpperCase() + key.slice(3);
    else if (key.includes("-") && !key.startsWith("aria-") && !key.startsWith("data-")) key = kebabToCamel(key);
    if (key === "style") {
      if (!value.includes("{{")) styleObj = cssToObj(restyle(value));
      else styleDyn = `dcCss(${interp(value, scope, restyle)})`;
      continue;
    }
    // An SVG's hex stroke / fill: an attribute cannot read a token, so it is drawn as the same property in the style.
    if ((key === "stroke" || key === "fill") && /^#[0-9A-Fa-f]{3,8}$/.test(value)) {
      paint[key] = restyle(value);
      continue;
    }
    const w = whole(value);
    if (w) {
      const x = expr(w[1], scope);
      attrs.push(`${key}={${key === "value" ? `dcValue(${x})` : key === "checked" ? `dcChecked(${x})` : x}}`);
    } else if (value.includes("{{")) attrs.push(`${key}={${interp(value, scope)}}`);
    else attrs.push(`${key}={${JSON.stringify(value)}}`);
  }
  const painted = Object.keys(paint).length > 0;
  if (styleDyn) attrs.push(`style={${painted ? `{ ...${styleDyn}, ...${JSON.stringify(paint)} }` : styleDyn}}`);
  else if (styleObj || painted) attrs.push(`style={${JSON.stringify({ ...(styleObj || {}), ...paint })}}`);
  if (classes.length || classExpr) {
    const parts = [classExpr, classes.length ? JSON.stringify(classes.join(" ")) : null].filter(Boolean);
    attrs.push(`className={${parts.length > 1 ? `[${parts.join(", ")}].filter(Boolean).join(" ")` : parts[0]}}`);
  }
  const kids = walkChildren(node, scope, ind + 1);
  const open = `<${real}${attrs.length ? " " + attrs.join(" ") : ""}`;
  if (!kids.length) return `${open} />`;
  return `${open}>\n${kids.map(k => pad + "  " + k).join("\n")}\n${pad}</${real}>`;
}

// ── run ──
const win = new Window();
const doc = win.document;
mkdirSync(OUT, { recursive: true });
const helmets = [];
for (const [file, name] of FILES) {
  const html = readFileSync(join(SRC, file), "utf8").replace(/\r\n/g, "\n"); // a Windows checkout writes CRLF; the output never depends on it
  const start = html.indexOf("<x-dc>") + "<x-dc>".length;
  const end = html.indexOf('<script type="text/x-dc"');
  let tplHtml = html.slice(start, end);
  for (const [from, to, count = 1] of PATCHES[file] ?? []) {
    const n = tplHtml.split(from).length - 1;
    if (n !== count) throw new Error(`${file}: a patch's anchor is found ${n} times, not ${count}: ${from.slice(0, 80)}`);
    tplHtml = tplHtml.split(from).join(to);
  }
  const helmet = tplHtml.match(/<helmet>([\s\S]*?)<\/helmet>/);
  if (helmet) helmets.push([file, helmet[1]]);
  const tpl = doc.createElement("template");
  tpl.innerHTML = encodeCase(tplHtml);
  loopN = 0;
  const kids = walkChildren(tpl.content, new Map(), 2);
  const body = `/* eslint-disable */
// @ts-nocheck — generated from the prototype; its values are the prototype logic's renderVals().
// GENERATED by tools/ir-quote/dc-to-tsx.mjs from .design/ir-quote/design_handoff_ir_quote/${file} — do not edit.
import { Fragment } from "react";
import { dcCss, dcList, dcS, dcText, dcValue, dcChecked, type DcVals, type DcComponents } from "../dc";

export function render${name.replace(/Tpl$/, "")}(v: DcVals, C: DcComponents) {
  return (
    <>
${kids.map(k => "      " + k).join("\n")}
    </>
  );
}
`;
  writeFileSync(join(OUT, name + ".tsx"), body);
  console.log("wrote", name, body.length);
}

// The stylesheets. Each screen draws in its own shadow root (IrQuoteScreens › Frame), so — as on the prototype's own
// page — nothing of the app's CSS reaches it: each gets its prototype's own <helmet> globals word for word (html / body
// read as the frame's .irq-root), the colour tokens, the keyframes and the hover / focus rules.
const globalsOf = file => {
  const h = (helmets.find(([f]) => f === file) || [])[1] || "";
  const style = (h.match(/<style>([\s\S]*?)<\/style>/) || [])[1] || "";
  return restyle(style)
    .replace(/(^|[}\s])((?:html|body)(?:\s*,\s*(?:html|body))*)\s*\{/g, (m, a) => a + ".irq-root{")
    .replace(/\.irq-root\{color-scheme:light\}/g, ".irq-root{color-scheme:var(--irq-look-scheme, light)}") // dark: native scroll bars and pickers too
    .trim();
};
colours.set("a3a39c", "--irq-c-a3a39c");
// The colours the ported logic hands the templates (dc.tsx › dcCss names them): tokens too.
for (const f of ["QuoteLogic.ts", "SettingsLogic.ts", "SettingsMobileLogic.ts"])
  for (const m of readFileSync(join(OUT, "../logic", f), "utf8").matchAll(/"(#[0-9A-Fa-f]{6})"/g)) hexVar(m[1]);
// Each token is the prototype's colour unless the app's look gives it another (globals.css › IR'S OWN LOOK, --irq-look-*,
// inherited through the shadow root's host); a sheet of paper keeps the prototype's whatever the look.
const all = [...colours.entries()].sort();
const tokens = ["  --irq-on: var(--irq-look-on, #FFFFFF);", "  --irq-glass: var(--irq-look-glass, 255,255,255);", "  --irq-edge: var(--irq-look-edge, 20,20,18);", "  --irq-cta: var(--irq-look-cta, #111111);", "  --irq-field: var(--irq-look-field, #FFFFFF);", "  --irq-page: var(--irq-look-page, #F7F7F5);", "  --irq-bar: var(--rv-glass-bar, #FFFFFF);", "  --irq-ground: var(--irq-look-ground, #F7F7F5);", "  --irq-card: var(--irq-look-card, #FFFFFF);", ...all.map(([h, n]) => `  ${n}: var(--irq-look-${h}, #${h.toUpperCase()});`)].join("\n");
const paper = ["--irq-on: #FFFFFF; --irq-glass: 255,255,255; --irq-edge: 20,20,18; --irq-field: #FFFFFF; --irq-page: #F7F7F5; --irq-bar: #FFFFFF; --irq-ground: #F7F7F5; --irq-card: #FFFFFF;", ...all.map(([h, n]) => `${n}: #${h.toUpperCase()};`)].join(" ");
const rules = [...pseudo.values()].map(p => {
  const sel = p.kind === "before" || p.kind === "after" ? `.${p.cls}::${p.kind}` : `.${p.cls}:${p.kind}`;
  return `${sel} { ${p.kind === "before" || p.kind === "after" ? p.css : importantify(p.css)} }`;
}).join("\n");
const base = [
  ":host { all: initial; display: block; height: 100%; }",
  `.irq-root {\n${tokens}\n  height: 100%;\n  color-scheme: var(--irq-look-scheme, normal);\n}`,
  `[data-irq-paper], canvas { ${paper} }`,
  ".sc-host { display: block; }",
  "/* IR'S OWN LOOK (2026-12-27): the phone's bottom bar is the app's floating pill (shell.module.css › .navGrid), Quote the place it stands on. */",
  "nav[data-irq-nav] { border-top: 0 !important; background: transparent !important; margin-top: calc(-82px - var(--safe-bottom, 0px)); pointer-events: none; }",
  "[data-irq-home] { padding-bottom: calc(100px + var(--safe-bottom, 0px)) !important; }",
  "nav[data-irq-nav] > div { height: 66px !important; margin: 6px 20px 10px; padding: 6px !important; align-items: center !important; box-sizing: border-box; border-radius: 33px; pointer-events: auto; background: var(--rv-glass-bar, var(--irq-c-ffffff)); box-shadow: var(--rv-glass-lift, 0 10px 28px rgba(0,0,0,.14)); -webkit-backdrop-filter: var(--rv-glass-blur, none); backdrop-filter: var(--rv-glass-blur, none); }",
  "nav[data-irq-nav] button { height: 52px !important; box-sizing: border-box; padding: 5px 0 6px !important; justify-content: center !important; gap: 1px !important; border-radius: 26px; }",
  "nav[data-irq-nav] button > span:first-child { height: 26px !important; }",
  "nav[data-irq-nav] button[aria-label='Quote'] { background: var(--irq-c-111111) !important; }",
  "nav[data-irq-nav] button[aria-label='Quote'] > span { color: var(--irq-c-f7f7f5) !important; }",
  "nav[data-irq-nav] button[aria-label='Quote'] > span:first-child { position: static !important; transform: none !important; width: 30px !important; border: 0 !important; background: transparent !important; box-shadow: none !important; }",
  "/* The quote header's Quote settings link shows only to those who may edit them (a patch in this script). */",
  '[data-irq-settings="false"] { display: none !important; }',
  '[data-irq-tabs="0"] { display: none !important; }',
  "/* iOS Safari zooms the page on a focused control under 16px and leaves it zoomed. globals.css holds this floor for the app, but it cannot reach into a shadow root. */",
  "input[type='search'] { -webkit-appearance: none; appearance: none; } input[type='search']::-webkit-search-cancel-button, input[type='search']::-webkit-search-decoration { display: none; }",
  "@media (max-width: 767px) { input:not([type='checkbox']):not([type='radio']):not([type='range']), select, textarea { font-size: 16px !important; } }",
  "/* iOS draws a date field at its own width, past its card; the prototype's fields fill the card. */",
  "input[type='date'] { -webkit-appearance: none; appearance: none; min-width: 0; max-width: 100%; display: block; text-align: left; }",
  "input[type='date']::-webkit-date-and-time-value { text-align: left; }",
  // iOS draws a date field's value at the top of its box (the user, 2026-11-09, an iPhone screenshot: "date 选择的日期置中"). Touch screens only: a computer keeps the prototype's field.
  "@media (pointer: coarse) { input[type='date'] { -webkit-appearance: none; appearance: none; display: flex; align-items: center; } input[type='date']::-webkit-date-and-time-value { text-align: left; margin: 0; } }",
  rules,
].join("\n");
const sheets = {
  QUOTE: [globalsOf("IR Quote v10.dc.html")],
  SETTINGS: [globalsOf("Quote Settings v4.dc.html")],
  SETTINGS_MOBILE: [globalsOf("Quote Settings Mobile.dc.html")],
};
const out = [
  "// GENERATED by tools/ir-quote/dc-to-tsx.mjs — do not edit: change the prototype or the script.",
  "// Each IR Quote screen's stylesheet, put into its shadow root: the shared base (tokens, hover / focus rules), then that",
  "// prototype's own page globals.",
  `const BASE = ${JSON.stringify(base)};`,
  ...Object.entries(sheets).map(([k, parts]) => `export const IRQ_CSS_${k} = BASE + ${JSON.stringify("\n" + parts.join("\n"))};`),
  "",
].join("\n");
writeFileSync(CSS_OUT, out);
console.log("colours", colours.size, "pseudo", pseudo.size);
