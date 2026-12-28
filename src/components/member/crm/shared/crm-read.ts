"use client";
// The CRM's slow reads through GET /member/crm-read, beside the screen's saves instead of in front of them (2026-12-28).
// The actions themselves stay: the route calls them, and they are the answers' types.
import type { fetchAdDaily, fetchAdThumbs, fetchCrmAssignedSince, fetchMetaAds } from "@/app/(member)/member/crm-actions";

async function get<T>(q: Record<string, string>): Promise<T | { ok: false; error: string }> {
  try {
    const r = await fetch(`/member/crm-read?${new URLSearchParams(q)}`, { credentials: "same-origin" });
    if (r.headers.get("content-type")?.includes("json")) return (await r.json()) as T;
  } catch { /* the line dropped */ }
  return { ok: false, error: "That could not be read. Try again." };
}

export const readMetaAds = () => get<Awaited<ReturnType<typeof fetchMetaAds>>>({ k: "ads" });
export const readAdDaily = (ids: string[], since: string, until: string) => get<Awaited<ReturnType<typeof fetchAdDaily>>>({ k: "daily", ids: ids.join(","), since, until });
export const readAdThumbs = (ids: string[]) => get<Awaited<ReturnType<typeof fetchAdThumbs>>>({ k: "thumbs", ids: ids.join(",") });
export const readAssignedSince = (from: string) => get<Awaited<ReturnType<typeof fetchCrmAssignedSince>>>({ k: "assigned", from });
