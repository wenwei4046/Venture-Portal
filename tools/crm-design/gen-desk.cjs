// Generates the CRM's desktop (Principal / Revenue Director, rev 1, 2026-10-13) from
// docs/design_handoff_crm_desktop_v2/prototypes/CrmFrame v2.dc.html into ONE component,
// src/components/member/crm/desk/DeskApp.tsx — the prototype's markup verbatim, bound to one view model
// (crm/desk/vm/app.ts) whose names are the prototype's own. Its hover / focus styles become
// crm/desk/desk-hover.module.css. Changes the design does not carry go in desk-patches.cjs (each must match once).
// Run from the repo: node tools/crm-design/gen-desk.cjs
const fs = require("fs"), path = require("path");
const dc = require("./dc2jsx.cjs");
const repo = path.resolve(__dirname, "../..");
const src = fs.readFileSync(path.join(repo, "docs/design_handoff_crm_desktop_v2/prototypes/CrmFrame v2.dc.html"), "utf8").replace(/\r/g, "");
const a = src.indexOf("</helmet>"), b = src.indexOf("</x-dc>");
if (a < 0 || b < 0) throw new Error("the template's <helmet> / </x-dc> moved");
const tpl = src.slice(a + "</helmet>".length, b);
const PATCHES = require("./desk-patches.cjs");

dc.opts.auto = "DH";
dc.opts.spans = true;
dc.opts.htmlEnd = true;
let body = dc.convert(tpl);
// The design's own assets, inlined as the phone CRM inlines its chat pattern: a relative assets/ path has no home in
// the app, and a data URI is the very bytes the prototype draws.
body = body.replace(/url\(assets\/([\w.-]+)\)/g, (_, f) => {
  const svg = fs.readFileSync(path.join(repo, "docs/design_handoff_crm_desktop_v2/prototypes/assets", f), "utf8");
  return `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27")}')`;
});
// DESK_PATCH_REPORT=1 lists every patch that does not match once instead of stopping at the first (porting to a new design).
const report = process.env.DESK_PATCH_REPORT === "1", missed = [];
for (const [from, to, why] of PATCHES) {
  if (!why) throw new Error(`desk patch without a reason: ${from}`);
  const n = typeof from === "string" ? body.split(from).length - 1 : (body.match(new RegExp(from.source, "g")) || []).length;
  if (n !== 1 && report) { missed.push(`${n}× ${why}`); continue; }
  if (n !== 1) throw new Error(`DeskApp: patch matched ${n} times: ${from}`);
  // `to` may be a function of the match's groups, to keep the design's own styles in what it rewrites.
  body = body.replace(from, to);
}
body = require("./desk-motion.cjs")(body);
// 4a's palette (2026-10-18, palette-4a.cjs): every hex the patches left becomes its --crm-* token.
body = require("./palette-4a.cjs")(body, "DeskApp");
// 4a's frame and pages (desk-4a.cjs), after the palette, whose tokens it matches.
body = require("./desk-4a.cjs")(body);
if (missed.length) console.log("patches not matched once:\n" + missed.join("\n"));
const apos = /[>}][^<>{}]*'[^<>{}]*[<{]/.test(body.replace(/"[^"]*"/g, '""'));
const code = `"use client";
${apos ? "/* eslint-disable react/no-unescaped-entities -- generated from the design; its text keeps its own apostrophes */\n" : ""}
// GENERATED from docs/design_handoff_crm_desktop_v2/prototypes/CrmFrame v2.dc.html (CRM Desktop rev 1) by
// tools/crm-design/gen-desk.cjs — markup and styles exactly as designed. Behaviour lives in ./vm/app.ts. To change the
// look, change the design (or tools/crm-design/desk-patches.cjs) and regenerate; never edit this file.
import { Fragment } from "react";
import type React from "react";
import DH from "./desk-hover.module.css";
import DX from "./desk-extras.module.css";
import { CallCard, ChatImg, ChatVideo, MediaAlbum, PdfCard, VoiceNote } from "../shared/chat-media-parts";
import { InfoValue } from "../shared/AdLink";
import { DeskReports } from "./DeskReports";
import { DeskWorkspace } from "./DeskWorkspace";
import { DeskLeaveCalPage } from "./DeskLeaveCal";
import { DeskTeamActivity } from "./DeskTeamActivity";
import { DeskDeals } from "./DeskDeals";
import { DeskOverview } from "./DeskOverview";
import { DeskTemplateFormat, DeskTemplateImport, DeskTemplateKind, DeskTemplateParts, DeskTemplateReview, WaText } from "./DeskTemplateMeta";
import { DeskFormTemplate } from "./DeskFormTemplate";
import { DeskTemplateGroups } from "./DeskTemplateGroups";
import { ${[...new Set([...body.matchAll(/<(Desk\w*4a\w*)\b/g)].map(m => m[1]))].sort().join(", ")} } from "./Desk4a";
import { DeskBook, DeskCardPicker, DeskAlerts, DeskAnalysis, DeskContactSide, DeskCustomerForm, DeskEmoji, DeskFoldRail, DeskActive, DeskAddAd, DeskLeadsByAd, DeskFormPages, DeskHistory, DeskNote, DeskPager, DeskPhoneForm, DeskPie, DeskRail } from "./DeskExtras";
import type { DeskVM } from "./vm/app";

/** The whole desktop CRM: the Revenue app's frame around it (sidebar, top bar), every page, pane, menu and the toast. */
export default function DeskApp({ v }: { v: DeskVM }) {
  return (<>${body}</>);
}
`;
fs.writeFileSync(path.join(repo, "src/components/member/crm/desk/DeskApp.tsx"), require("./ir-marks.cjs")(require("./white-4a.cjs")(code), "DeskApp"));
fs.writeFileSync(path.join(repo, "src/components/member/crm/desk/desk-hover.module.css"),
  "/* GENERATED by tools/crm-design/gen-desk.cjs from the design's style-hover / style-focus. Do not edit. */\n" + require("./white-4a.cjs")(require("./palette-4a.cjs")(dc.autoCss(), "desk-hover"))
    // IR lights a row in its own blue / gold (globals.css › --crm-pick-tint); elsewhere it is the same tint and nothing moves.
    .replaceAll("var(--crm-tint-attention)", "var(--crm-pick-tint)"));
// The binding surface: every v.<name> the markup reads (the view model must give each).
const names = [...new Set([...body.matchAll(/\bv\.([A-Za-z_$][\w$]*)/g)].map(m => m[1]))].sort();
fs.writeFileSync(path.join(__dirname, "desk-bindings.txt"), names.join("\n") + "\n");
console.log("DeskApp", code.length, "bindings", names.length);
