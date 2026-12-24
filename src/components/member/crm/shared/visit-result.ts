/**
 * A visit's result marked, and marked again, from the chat's ⋮ › Appointment (the owner, 2026-12-24: "当我点回appointment 我可以
 * 再次去remark ，即使过了很久，因为这个需要时间去f/up"). The Calendar asks once and lists 14 days back; here the customer's
 * last visit takes a result however old it is and whatever it was marked, until the customer is Won (mig 20261224210000).
 * Shared by Mine's chat, the Team chat and the desktop's; the sheets are action-sheet.tsx and won-later.tsx.
 */
import type { CrmCustomer, CrmData, CrmVisit } from "@/lib/member/crm-data";
import type { SalesActions } from "../sales/actions";
import { dayLabel, timeLabel } from "../sales/vm/common";
import { openActions, type SheetAction } from "./action-sheet";
import { askKeyPhoto } from "./key-photo";
import { oneAtATime } from "./once";
import { askLost, askWon } from "./won-later";

type Act = Pick<SalesActions, "wonFiles" | "outcome" | "toast" | "keyPhoto">;
type Who = Pick<CrmCustomer, "id" | "name">;
type Data = Pick<CrmData, "visits" | "rooms">;

/** The customer's last visit, once its time has come. None while a visit is still ahead (Appointment changes that one), and
 * none once the customer is Won. */
export function visitToMark(c: Pick<CrmCustomer, "id" | "status"> | undefined, data: Pick<CrmData, "visits">, now: Date): CrmVisit | undefined {
  if (!c || c.status === "won") return undefined;
  const last = data.visits.filter(v => v.customerId === c.id && v.state !== "cancelled").sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime())[0];
  return last && (last.state !== "booked" || new Date(last.start) <= now) ? last : undefined;
}

/** Where a showroom hands its key over, a visit is not marked before the photo of the key returned: asked here, then `then`. */
function afterKey(v: CrmVisit, came: boolean, data: Data, act: Act, then: () => void) {
  const keys = !!data.rooms.find(r => r.id === v.showroomId)?.keys;
  const due = keys && !v.keyBack && (came ? v.state !== "attended" : !!v.keyOut);
  if (!due) { then(); return; }
  askKeyPhoto({
    title: "Photo of the key returned", sub: "Take or choose a photo of the key handed back, then mark the visit.",
    run: async file => { const ok = await oneAtATime(`key:${v.id}`, () => act.keyPhoto(v.id, "back", file)); if (ok) { act.toast("Key returned · photo saved"); then(); } return !!ok; },
  }, act.toast);
}

/** The chat's Mark as Won: the key's photo first where one is due, then the amount and the two files. */
export const markWon = (v: CrmVisit, c: Who, data: Data, act: Act) => afterKey(v, true, data, act, () => askWon({ visitId: v.id, name: c.name, act }));

const RESULT = { follow_up: "Follow up", won: "Won", lost: "Lost", rebooked: "Rebooked" } as const;

/** Appointment on a visit that has been: Show up or No show, then what came of it. `other`: what Appointment did before. */
export function askVisitResult(v: CrmVisit, c: Who, data: Data, act: Act, other: { label: string; run: () => void }) {
  const at = new Date(v.start), room = (data.rooms.find(r => r.id === v.showroomId)?.name ?? "Showroom").replace(/ showroom$/i, "");
  const call = v.typeId === "phone", yes = call ? "Picked up" : "Show up", no = call ? "Didn't pick up" : "No show";
  const where = `${room} · ${dayLabel(at)}, ${timeLabel(at)}`;
  const now = v.state === "booked" ? "Not marked yet" : `Marked ${v.state === "attended" ? yes : no}${v.outcome ? ` · ${RESULT[v.outcome]}` : ""}`;
  const result = (came: boolean) => () => afterKey(v, came, data, act, () => {
    const follow: SheetAction = { label: "Follow up", run: () => { void oneAtATime(`mark:${v.id}`, () => act.outcome(v.id, came, "follow_up")).then(ok => { if (ok) act.toast(`${c.name} marked Follow up`); }); } };
    openActions({ title: `${c.name} · ${came ? yes : no}`, sub: where, actions: [
      follow,
      ...(came ? [{ label: "Won", primary: true, run: () => askWon({ visitId: v.id, name: c.name, act }) }] : []),
      { label: "Lost", danger: true, run: () => askLost({ visitId: v.id, name: c.name, came, act }) },
    ] });
  });
  openActions({ title: "Appointment", sub: `${where}\n${now}`, actions: [
    { label: yes, primary: true, run: result(true) },
    { label: no, run: result(false) },
    other,
  ] });
}
