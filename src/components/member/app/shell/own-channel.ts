"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

/** Which thing of one's own moved: all that is ever said there (migs 20261014223000 and, for `crm`, 20270103010000). */
export type OwnNews = "notice" | "memo" | "request" | "crm";
const NEWS: readonly OwnNews[] = ["notice", "memo", "request", "crm"];

export interface OwnEar {
  hear: (news: OwnNews) => void;
  /** Whether the channel is heard: told when it is joined, when it is lost, and when it is joined again. */
  heard?: (now: boolean) => void;
}

interface Line { ears: Set<OwnEar>; heard: boolean; close: () => void }
const lines = new Map<string, Line>();

/**
 * The login's own private channel, `bell:<login>`: the database says there which of their things moved, never what it says, and
 * nobody else may listen. The bell and the CRM's number both go by it, so it is joined once for the two: a second join under
 * the same name is handed the first one's channel, and whoever left first would close it for the other.
 */
export function listenToOwn(account: string, ear: OwnEar): () => void {
  const line = lines.get(account) ?? join(account);
  line.ears.add(ear);
  if (line.heard) ear.heard?.(true);
  return () => {
    line.ears.delete(ear);
    // A moment later: what is drawn again leaves and listens again at once.
    setTimeout(() => {
      if (line.ears.size || lines.get(account) !== line) return;
      lines.delete(account);
      line.close();
    }, 0);
  };
}

function join(account: string): Line {
  const db = createClient();
  let channel: RealtimeChannel | null = null;
  let gone = false;
  const line: Line = {
    ears: new Set(),
    heard: false,
    close: () => {
      gone = true;
      if (channel) void db.removeChannel(channel);
    },
  };
  lines.set(account, line);
  void (async () => {
    // A private channel joins with the session's own token: Realtime asks realtime.messages' policy who may listen.
    await db.realtime.setAuth().catch(() => undefined);
    // Left a moment ago (another view's shell stood here): one of the same name cannot be joined until it is gone.
    const old = db.getChannels().find(c => c.topic === `realtime:bell:${account}`);
    if (old && !gone) await db.removeChannel(old);
    if (gone) return;
    channel = db.channel(`bell:${account}`, { config: { private: true } });
    for (const news of NEWS) channel.on("broadcast", { event: news }, () => line.ears.forEach(ear => ear.hear(news)));
    channel.subscribe(status => {
      const now = status === "SUBSCRIBED";
      if (gone || now === line.heard) return;
      line.heard = now;
      line.ears.forEach(ear => ear.heard?.(now));
    });
  })();
  return line;
}
