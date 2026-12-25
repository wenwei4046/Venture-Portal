// Beside the timeline (audit-timeline.tsx, a component's file), so that the server may call it too.
/** Day + month in the timeline's words ("8 Nov"), and the 24-hour time ("8:40"), in the office's clock (UTC+8). */
export function auditWhen(iso: string): { date: string; time: string } {
  const d = new Date(new Date(iso).getTime() + 8 * 3_600_000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return { date: `${d.getUTCDate()} ${months[d.getUTCMonth()]}`, time: `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, "0")}` };
}
