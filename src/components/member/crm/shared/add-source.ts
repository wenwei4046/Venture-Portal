/**
 * Where a customer added by hand came from (the owner, 2026-12-08: "多一个来源可以让他们写 (Ex: Cold Call, from property
 * list)"). Free text, with a few ready answers to tap; kept as crm_contacts.extra.source through crm_save_details (which
 * merges extra), saved with Customer info — on the phone's + and the desktop's Add customer alike.
 */
export const SOURCE_SUGGESTIONS = ["Cold call", "Property list", "Walk-in", "Referral"] as const;

/** At most 80 characters, trimmed; "" when nothing was typed. */
export const tidySource = (s: string) => s.trim().slice(0, 80);

/** Lays the source over a Customer info save's extra, leaving the rest of it as it is. */
export function withSource<T extends { extra?: Record<string, string | null> }>(f: T, source: string): T {
  const s = tidySource(source);
  return s ? { ...f, extra: { ...(f.extra ?? {}), source: s } } : f;
}
