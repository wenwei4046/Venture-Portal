import type { CrmEvent } from "@/lib/member/crm-data";

/**
 * A list made of the CRM's data, kept until something it is made of changes (2026-12-25). A click changes none of it, yet
 * the chats' list and the alerts were worked out again by every page that reads them, several times a click. `by`: what it
 * is made of besides the data itself. Everybody who asks is given the same list: never sort it or change it in place.
 */
export function kept<C extends { data: object }, T>(by: (ctx: C) => readonly unknown[], make: (ctx: C) => T): (ctx: C) => T {
  const last = new WeakMap<object, { by: readonly unknown[]; made: T }>();
  return ctx => {
    const now = by(ctx), had = last.get(ctx.data);
    if (had && had.by.every((x, i) => x === now[i])) return had.made;
    const made = make(ctx);
    last.set(ctx.data, { by: now, made });
    return made;
  };
}

const BY_CUSTOMER = new WeakMap<readonly CrmEvent[], Map<string, CrmEvent[]>>(), NONE: readonly CrmEvent[] = [];
/** One customer's events, in the order the data has them — without looking through everybody's for each customer. */
export function eventsOf(events: readonly CrmEvent[], customerId: string): readonly CrmEvent[] {
  let by = BY_CUSTOMER.get(events);
  if (!by) {
    by = new Map();
    for (const e of events) { const l = by.get(e.customerId); if (l) l.push(e); else by.set(e.customerId, [e]); }
    BY_CUSTOMER.set(events, by);
  }
  return by.get(customerId) ?? NONE;
}
