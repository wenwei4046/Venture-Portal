import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { User } from "@/types";
import { loginIsPersonal } from "@/lib/account/personal-login";
import { noticesFromRow, type Notices } from "@/lib/push/notices";
import { loadMyNotices } from "@/lib/push/notices-server";
import { createClient } from "@/lib/supabase/server";
import { isPrincipalAccount } from "@/lib/view-as";
import { viewingAsSomebody } from "@/lib/view-as-person";
import { notMineRequestsFromRow, type NotMineRequest } from "./not-mine-requests";
import { loadMemberData } from "./server";
import { shareRequestsFromRow, type ShareRequest } from "./share-requests";
import type { MemberData } from "./types";

/** What the Revenue app opens on, whoever opens it. */
export interface MemberOpening {
  data: MemberData;
  /** Their bell. None for the Principal, who opens the app to view members. */
  notices: Notices | undefined;
  /** The login is a person's own, not a shared one: Profile › Change password. */
  personal: boolean;
  /** The share and Not my order requests they are in; undefined where the app reads them itself. */
  shares?: ShareRequest[];
  notMine?: NotMineRequest[];
}

/** What member_opening() answers; a part its reader refused is not there, and the snapshot's refusal is `refused`. */
interface Opened { snapshot?: MemberData; refused?: string; notices?: unknown; personal?: boolean; shares?: unknown; notMine?: unknown }

/**
 * The app's open in one question (2027-01-02 — Loo: "do it"; mig 20270103200000): the lite snapshot, the bell, whether the login is
 * their own, and the two lists of requests the bell and Today count. It was three as the page was drawn, as often as it was drawn, and
 * two more from the browser. Each part still asks the database who is calling, and one that refuses closes itself alone.
 */
export async function loadOpening(user: User): Promise<MemberOpening> {
  // The Principal reads another snapshot and has no bell or requests here: two questions, as before.
  if (isPrincipalAccount(user)) {
    const [data, personal] = await Promise.all([loadMemberData({ lite: true }), loginIsPersonal()]);
    return { data, notices: undefined, personal };
  }
  const db = (await createClient()) as unknown as SupabaseClient;
  // A GET: supabase-js asks it again when the connection drops, and never a POST.
  const { data: row, error } = await db.rpc("member_opening", {}, { get: true });
  // A part too slow stops the whole question (nothing in the database may catch a cancelled one): asked apart, as it was, it stops itself alone.
  if (error) {
    console.error(`[member] the open did not come in one: ${error.code} ${error.message.slice(0, 200)}`);
    const [data, notices, personal] = await Promise.all([loadMemberData({ lite: true }), loadMyNotices(), loginIsPersonal()]);
    return { data, notices, personal };
  }
  const opened = (row ?? {}) as Opened;
  return {
    data: await loadMemberData({ lite: true, asked: opened }),
    notices: opened.notices ? noticesFromRow(opened.notices) : { unread: 0, items: [] },
    // Viewing as somebody, the session is another's view and reads only (lib/account/personal-login.ts).
    personal: opened.personal === true && !(await viewingAsSomebody()),
    shares: opened.shares ? shareRequestsFromRow(opened.shares) : undefined,
    notMine: opened.notMine ? notMineRequestsFromRow(opened.notMine) : undefined,
  };
}
