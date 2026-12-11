// Changes to the generated desktop CRM (gen-desk.cjs) that the design does not carry. Each is [from, to, why]; each
// must match exactly once in the generated markup, so a regenerated design that moved it fails loudly here.
// Every one is listed for the owner in docs/design/crm-desktop-rev1/BUILD-NOTES.md.
module.exports = [
  [`Not assigned yet · leads wait in Inbox unassigned</span>`, `Not assigned yet · goes to the Revenue Director</span>`,
    "No Organic Leads (the owner, 2026-10-13): an ad nobody set is dealt evenly across the teams — no lead waits unassigned; an enquiry from no ad goes to the Revenue Director."],
  // ── v2's sidebar: Sign out signs out; CRM alerts counts the alerts (the design writes a sample 7).
  [/(<button type="button" onClick=)\{v\.closeMeMenu\}( style=\{\{[^\n]*?\}\} className=\{DH\.h\d+\}><svg[\s\S]*?<\/svg>Sign out<\/button>)/, "$1{v.signOutMe}$2",
    "The profile menu's Sign out signs out of the Revenue app (it only closed the menu in the prototype)."],
  [/(<span>CRM alerts<\/span>\s*<\/>\)\}\s*)<span style=\{\{([^\n]*?)\}\}>7<\/span>/, "$1{!!(v.alertsHas) && (<span style={{$2}}>{v.alertsN}</span>)}",
    "CRM alerts' badge is the number of alerts (rev 1 drew the design's sample 7 whatever there was); none, no badge."],
  // ── The Revenue app's own top bar: its real words and buttons (the prototype draws them as text) ──
  [`borderRadius: "14px", background: "#FFFFFF", fontFamily: "Inter, sans-serif", color: "#3F2B22", WebkitFontSmoothing: "antialiased", boxShadow: "0 1px 2px rgba(63,43,34,.08), 0 12px 40px rgba(63,43,34,.10)" }}`,
    `borderRadius: v.frameRadius, background: "#FFFFFF", fontFamily: "Inter, sans-serif", color: "#3F2B22", WebkitFontSmoothing: "antialiased", boxShadow: v.frameShadow }}`,
    "The prototype's frame is a picture on its canvas (rounded, shadowed); in the app it is the screen itself."],
  [`fontSize: "15px" }}>Good morning, <span`, `fontSize: "15px" }}>{v.greetWord}, <span`, "The greeting follows the time of day, as the Revenue app's does."],
  [`boxSizing: "border-box" }}><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#BD4A19" }}>
          </span>Fair view<svg`,
    `boxSizing: "border-box", cursor: v.subCur }} onClick={v.openSubDept}><span style={{ width: "7px", height: "7px", borderRadius: "50%", background: "#BD4A19" }}>
          </span>{v.subLabel}<svg`,
    "The sub-department switcher: its real name, and it opens the Revenue app's switcher."],
  [`whiteSpace: "nowrap" }}>Sat 3 Oct 2026 · Q4 2026</span>`, `whiteSpace: "nowrap" }}>{v.dateLine}</span>`, "Today's date (the office's), not the prototype's."],
  // ── Controls the design draws but does not wire ──
  [/(\{\(v\.filters\)\.map\(\(f, f_i\) => \(<Fragment key=\{f_i\}>\s*<span) style=\{\{/, `$1 onClick={f.pick} style={{ cursor: "pointer", `,
    "Inbox's status chips filter the list (the design draws them; C1)."],
  [/(\{!!\(o\.off\) && \(<>\s*<span) style=\{\{ height: "28px", lineHeight: "28px", padding: "0 12px", borderRadius: "8px", color: "#806B60", fontSize: "13px", fontWeight: "550", whiteSpace: "nowrap" \}\}>\{o\.label\}/,
    `$1 onClick={o.pick} style={{ height: "28px", lineHeight: "28px", padding: "0 12px", borderRadius: "8px", color: "#806B60", fontSize: "13px", fontWeight: "550", whiteSpace: "nowrap", cursor: "pointer" }}>{o.label}`,
    "Insight's period switch switches (Today / This week / This month / Custom)."],
  [/(\{!!\(v\.showPeriodCompact\) && \(<>\s*<span) style=\{\{/, `$1 onClick={v.cyclePeriod} style={{ cursor: "pointer", `,
    "The compact period chip (Director, 1280) steps through the periods."],
  [`color: "#C9B8AC" }}>Free · 2 per slot</span>`, `color: "#C9B8AC" }}>{v.freeLabel}</span>`, "A free slot says the showroom's own booking limit."],
  [/(<button type="button" onClick=)\{v\.awMenuToggle\}( style=\{\{[^\n]*\n(?:[^\n]*\n){4}\s*<\/span>Customer info<\/button>)/, `$1{v.awInfo}$2`, "Awaiting reply's ⋮ Customer info opens Customer info."],
  [/(<button type="button" onClick=)\{v\.awMenuToggle\}( style=\{\{[^\n]*\n(?:[^\n]*\n){4}\s*<\/span>Appointment<\/button>)/, `$1{v.awBook}$2`, "Awaiting reply's ⋮ Appointment books / changes the visit."],
  [/(<span) (style=\{\{ display: "inline-flex", alignItems: "center", gap: "6px", height: "34px", padding: "0 14px", boxSizing: "border-box", borderRadius: "17px", border: "1px solid #EBDDD2", color: "#BD4A1[^\n]*?)\}\}>(\s*<svg[^\n]*\n\s*<path d="M12 20h9M16\.5 3\.5a2\.1 2\.1 0 0 1 3 3L7 19l-4 1 1-4Z">)/,
    `$1 onClick={v.editInfo} $2 }}>$3`, "Customer info's Edit edits the customer (the form the Principal / Director set)."],
  // ── Screens the design does not draw, in its style (desk/DeskExtras.tsx) ──
  ["{!!(v.kAlerts) && (<>", "{!!(v.kBook) && (<DeskBook v={v.book} />)}{!!(v.kNote) && (<DeskNote v={v.note} />)}{!!(v.kForm) && (<DeskCustomerForm v={v.cform} />)}{!!(v.kAlerts) && (<>",
    "Booking a visit, a note and editing a customer open in the pane (built in the design's style)."],
  ["{!!(v.isMwtOp) && (<>", "{!!(v.isHistOp) && (<DeskHistory v={v.history} />)}{!!(v.isMwtOp) && (<>", "Settings › History (the owner, 2026-10-13): who changed which setting, when."],
  // ── Inbox's rows show the ⋮ menu's marks (README › Inbox, "To build"): pinned first with a pin, a muted bell, the unread
  // count (a dot when only marked unread) — the CRM alerts badge's look, the time in rust while unread, as the phone's.
  [`<small style={{ fontSize: "12px", color: "#A8968B", whiteSpace: "nowrap" }}>{c.time}</small>`,
    `{!!(c.muted) && (<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#A8968B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "0 0 auto", alignSelf: "center" }}><path d="M13.7 21a2 2 0 0 1-3.4 0M18.6 13A17.9 17.9 0 0 1 18 8M6.3 6.3A5.9 5.9 0 0 0 6 8c0 7-3 9-3 9h14M18 8a6 6 0 0 0-9.3-5M2 2l20 20"></path></svg>)}{!!(c.pinned) && (<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#A8968B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "0 0 auto", alignSelf: "center" }}><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"></path></svg>)}<small style={{ fontSize: "12px", color: c.timeFg, fontWeight: c.timeW, whiteSpace: "nowrap" }}>{c.time}</small>`,
    "An Inbox row shows the chat's pin and mute (the ⋮ menu's Pin chat and Mute, README › To build)."],
  [`<span style={{ fontSize: "13.5px", color: "#806B60", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.msg}</span>`,
    `<span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: "0" }}><span style={{ flex: "1", minWidth: "0", fontSize: "13.5px", color: "#806B60", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.msg}</span>{!!(c.unreadN) && (<span style={{ flex: "0 0 auto", minWidth: "20px", height: "20px", padding: "0 6px", boxSizing: "border-box", borderRadius: "10px", background: "#BD4A19", color: "#fff", fontSize: "11px", fontWeight: "700", display: "inline-grid", placeItems: "center" }}>{c.unreadN}</span>)}{!!(c.unreadDot) && (<span style={{ flex: "0 0 auto", width: "10px", height: "10px", borderRadius: "50%", background: "#BD4A19" }}></span>)}</span>`,
    "…and its unread messages (Mark as unread: a dot), README › To build."],
  // v2's chat, every message in its markup (desk-chat-v2.cjs). Awaiting reply's chat left the menu in v2 (unreachable; unpatched).
  ...require("./desk-chat-v2.cjs"),
  // Channels: its sample facts as the real ones; what Meta keeps to itself opens Meta (desk-channels.cjs).
  ...require("./desk-channels.cjs"),
  ...require("./desk-contacts.cjs"),
  ...require("./desk-assign.cjs"),
  // Meta is not connected yet (PROPOSALS.md C, waiting for the owner): the line says so instead of the sample's
  // "Synced from Meta Ads · 9:00 am". The compact page's first, then the full page's (the only one left).
  [/(>Ads Performance<\/strong>\s*<span [^>]*><span style=\{\{ width: "7px", height: "7px", borderRadius: "50%", background: )"#3FA06B"( \}\}>\s*<\/span>)Synced from Meta Ads · 9:00 am/,
    "$1v.metaDot$2{v.metaSync}", "Ads Performance (compact) says whether Meta is connected."],
  [/(<span style=\{\{ width: "7px", height: "7px", borderRadius: "50%", background: )"#3FA06B"( \}\}>\s*<\/span>)Synced from Meta Ads · 9:00 am/,
    "$1v.metaDot$2{v.metaSync}", "Ads Performance says whether Meta is connected."],
  // (rev 1's Full time editor height fix is gone: v2's editor has no clipped boxes for the scroller to squeeze.)
  // Insight › Ads Performance: "+ Metrics · N" before View all picks the cards (the owner, 2026-10-13).
  ['<button type="button" onClick={v.goAdsPerf}', '<DeskCardPicker v={v} />\n                  <button type="button" onClick={v.goAdsPerf}', "Insight's ad cards are picked as Ads Performance's columns are."],
  // Ads Performance: drag a header's right edge to size its column (the owner, 2026-10-13) — resize-patches.cjs.
  ...require("./resize-patches.cjs"),
  // Insight › Ads Performance's table sorts and sizes as Ads Performance's (the owner, 2026-10-13) — insight-table-patches.cjs.
  ...require("./insight-table-patches.cjs"),
  // Ads to teams' editor names its ad (the owner, 2026-10-16: the chat showed Meta's headline "Chat with us" — "顯示廣告的
  // 名稱"): the title is typed in place for CRM · Manage (vm/assign.ts › ad.canName; crm_name_ad), Meta's headline as the
  // hint. The prototype harness binds no canName, so its frames keep the design's title.
  ['<strong style={{ fontSize: "15px", fontWeight: "650", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.ad.name}</strong>',
    '{v.ad.canName ? (<input aria-label="Ad name" value={v.ad.nameDraft} onChange={v.ad.onName} onBlur={v.ad.saveName} onKeyDown={v.ad.nameKey} placeholder={v.ad.headline} maxLength={120} style={{ width: "100%", boxSizing: "border-box", margin: "0", padding: "1px 0 3px", border: "0", borderBottom: "1px dashed #D9C7BA", borderRadius: "0", background: "transparent", font: "inherit", fontSize: "15px", fontWeight: "650", color: "#3F2B22", outline: "none" }} />) : (<strong style={{ fontSize: "15px", fontWeight: "650", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.ad.name}</strong>)}',
    "Ads to teams' editor: the ad's name typed in place (CRM · Manage), saved on blur / Enter through crm_name_ad; the harness keeps the title."],
  [/(textWrap: "pretty") (\}\}>\s*\{\(v\.cltE\.dsegs\))/, "$1, whiteSpace: \"pre-wrap\" $2",
    "A cold lead template's preview keeps its line breaks, as the customer's WhatsApp will (the owner, 2026-11-04: \"为什么不能空格\")."],
  [/(title="Click to edit" style=\{\{ position: "relative", padding: )"16px 18px"/, `$1"38px 18px 16px"`,
    "A template card leaves the top for its Edit, which sat over a long message's first line (the owner, 2026-11-04: \"overlap\")."],
  [/(textWrap: "pretty") (\}\}>\s*\{\(t\.segs\))/, "$1, whiteSpace: \"pre-wrap\" $2",
    "A template card's message keeps its line breaks, as the customer's WhatsApp will (2026-11-04)."],
  [/(\{\(v\.cltE\.chOpts\)\.map\(\(c, c_i\) => \(<Fragment key=\{c_i\}>[\s\S]*?<\/Fragment>\)\)\}\s*<\/div>\s*<\/div>)/, "$1{!!(v.cltE.kind) && (<DeskTemplateKind v={v.cltE.kind} />)}",
    "A template's language (English · 中文) and category (Marketing · Utility), sent to Meta with it — every one went as English marketing (the owner, 2026-11-04: \"在crm 没得选中英\", \"是不是能选它是营销还是实用性\")."],
  [`<button type="button" onClick={v.cltNewT} `, `<DeskTemplateReview url={v.cltReviewUrl} /><button type="button" onClick={v.cltNewT} `,
    "Beside New template: Meta's WhatsApp Manager, where every template's review stands, and a Copy link (the owner, 2026-11-04: \"做一个按钮是可以导入到看审核状态，或也可以是复制链接的功能\")."],
  [/(ref=\{v\.cltTaRef\}[^\n]*\n\s*<\/textarea>)/, "$1<DeskTemplateFormat draft={v.cltE.draft} setDraft={v.cltE.setDraft} />",
    "Under the message: Bold · Italic · Strikethrough · Monospace in WhatsApp's own marks (the owner, 2026-11-04: \"我能放粗体，斜体，底线等吗？\" — WhatsApp has no underline)."],
  [/(\{\(v\.cltE\.dsegs\)\.map\(\(g, g_i\) => \(<Fragment key=\{g_i\}>[\s\S]*?)\{!!\(g\.txt\) && \(<>\{g\.t\}<\/>\)\}/, "$1{!!(g.txt) && (<WaText t={g.t} />)}",
    "The editor's preview draws WhatsApp's formatting as the customer will see it (2026-11-04)."],
  [/(\{\(t\.segs\)\.map\(\(g, g_i\) => \(<Fragment key=\{g_i\}>[\s\S]*?)\{!!\(g\.txt\) && \(<>\{g\.t\}<\/>\)\}/, "$1{!!(g.txt) && (<WaText t={g.t} />)}",
    "A template card draws WhatsApp's formatting too (2026-11-04)."],
  [`<DeskTemplateReview url={v.cltReviewUrl} />`, `<DeskTemplateImport v={v.cltImport} /><DeskTemplateReview url={v.cltReviewUrl} />`,
    "Import from Meta beside Review status in Meta: the templates approved in WhatsApp Manager come into the CRM (the owner, 2026-11-19: \"做导入功能\")."],
  [/(\{\(t\.segs\)\.map\(\(g, g_i\) => \(<Fragment key=\{g_i\}>[\s\S]*?<\/Fragment>\)\)\}\s*<\/div>)(\s*<span[\s\S]*?<\/svg>)Edit(<\/span>)/,
    "$1{!!(t.meta) && (<DeskTemplateParts p={t.meta} />)}$2{t.editWord ?? \"Edit\"}$3",
    "An imported template's title, picture / video / PDF (attached here), footer and buttons under its message, and its corner says From Meta — its words are WhatsApp Manager's (2026-11-19)."],
  [/(<DeskTemplateImport v=\{v\.cltImport\} \/>[\s\S]*?New template<\/button>\s*<\/div>)/, "$1{!!(v.cltForm) && (<DeskFormTemplate v={v.cltForm} />)}",
    "Above the template cards: Send a template when a form comes in — On / Off and a template per language (Chinese, English, Other languages), one Save; an Instant Form lead is sent it at once (the owner, 2026-11-30; mig 20261130041254). The prototype harness binds no cltForm, so its frames are as designed."],
  // Cold lead templates in groups (2026-12-11, mig 20261211180000; the owner: "比方说A的广告，我用这一类的template").
  ["{!!(v.cltForm) && (<DeskFormTemplate v={v.cltForm} />)}",
    "{!!(v.cltForm) && (<DeskFormTemplate v={v.cltForm} />)}{!!(v.cltGroups) && (<div style={{ display: \"flex\", flexDirection: \"column\", gap: \"12px\", marginBottom: \"16px\" }}><TemplateGroupPills v={v.cltGroups} /><TemplateGroupsByAd v={v.cltGroups} /></div>)}",
    "Above the template cards: the group filter's pills (All · each group · No group) and By ad — an ad's groups whose templates its customers are offered first (★) in the cold chat's Send template list. The prototype harness binds no cltGroups, so its frames are as designed."],
  [`<div style={{ padding: "0 20px 18px", flex: "1", display: "flex", flexDirection: "column" }}>`,
    `<div style={{ padding: "0 20px 18px", flex: "1", display: "flex", flexDirection: "column" }}>{!!(t.grp) && (<div style={{ marginBottom: "10px" }}><TemplateGroupPick group={t.grp.group} names={t.grp.names} can={t.grp.can} save={t.grp.save} /></div>)}`,
    "A template card's group, typed in place (saved on Enter or leaving it; empty takes it off)."],
];

