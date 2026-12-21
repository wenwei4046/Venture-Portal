import { roomHidden, type CrmData, type CrmRoom } from "@/lib/member/crm-data";
import type { PanelActions } from "../panel/actions";

/** Hide from sales, as the phone and the desktop show it: off the sales team's lists and Book visit; booked visits stay. */
export function hideRoomVM(r: CrmRoom | null, data: Pick<CrmData, "visits" | "partnerBookings">, now: Date, act: Pick<PanelActions, "setRoomHidden">, toast: (t: string) => void) {
  const on = roomHidden(r);
  const n = r ? [...data.visits, ...(data.partnerBookings ?? [])].filter(v => v.showroomId === r.id && v.state === "booked" && new Date(v.start) > now).length : 0;
  const stay = n ? ` · ${n} booked visit${n === 1 ? " stays" : "s stay"}` : "";
  return { can: !!r, on, sub: on ? `Sales can't see or book it${stay}` : "Sales can see and book it",
    toggle: () => { if (r) void act.setRoomHidden(r.id, !on).then(ok => { if (ok) toast(on ? `${r.name} is shown to sales again` : `${r.name} is hidden from sales${stay}`); }); } };
}
