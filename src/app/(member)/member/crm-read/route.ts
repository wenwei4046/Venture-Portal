/**
 * The CRM's slow reads as a GET (2026-12-28, the user: "要改东西的时候很慢"): the browser runs Server Actions one at a time, so
 * a save made while Meta was being asked (seconds) waited for that answer first. A GET does not queue. Read-only: each
 * is the very action it stands for, with that action's own gate asked under the member's own session.
 *
 *   GET /member/crm-read?k=ads · ?k=daily&ids=1,2&since=&until= · ?k=thumbs&ids= · ?k=assigned&from=
 */
import { fetchAdDaily, fetchAdThumbs, fetchCrmAssignedSince, fetchMetaAds } from "../crm-actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, ids = (q.get("ids") ?? "").split(",").filter(Boolean), day = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(k) ?? "") ? q.get(k)! : "");
  const reads: Record<string, () => Promise<unknown> | null> = {
    ads: () => fetchMetaAds(),
    daily: () => (day("since") && day("until") ? fetchAdDaily(ids, day("since"), day("until")) : null),
    thumbs: () => fetchAdThumbs(ids),
    assigned: () => fetchCrmAssignedSince(q.get("from") ?? ""),
  };
  const k = q.get("k") ?? "", answer = Object.hasOwn(reads, k) ? await reads[k]() : null;
  if (!answer) return Response.json({ ok: false, error: "That could not be read." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  return Response.json(answer, { headers: { "Cache-Control": "private, no-store" } });
}
