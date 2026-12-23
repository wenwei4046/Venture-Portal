/**
 * What a message the CRM sent by itself says under it (msg-info's *Sent by*, both phone chats' bubble line): an auto-reply
 * (mig 20261019120000), or the template an Instant Form lead is sent at once (2026-11-30, mig 20261130041254). Neither is
 * an answer of ours — New, Attention and the first reply skip `auto`; the form template is still the template the reply
 * colours count from (reply-groups.ts › replyAnchor).
 */
export const autoWord = (m: { kind?: string }) => (m.kind === "template" ? "Auto · form template" : "Auto-reply");
