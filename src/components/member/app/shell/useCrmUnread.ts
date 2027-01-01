"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ask, settleRead, type RevenueSource, type TrackRead } from "../source";
import { listenToOwn } from "./own-channel";

/** What comes within a moment is one read, a moment after the last of it. */
export const LIVE_SETTLE_MS = 400;
/** While the database is not heard the figure is read now and then all the same, as long as it is looked at. */
export const DEAF_MS = 5 * 60_000;
/** Heard again after it was lost, the open apps read within so long of one another: not all in the same moment. */
export const BACK_MS = 20_000;

/**
 * Today's CRM chat button, its figure (2026-10-14 — the "Revenue app refresh" handoff §2; the user: the customers'
 * messages not read yet, the CRM's own Inbox figure, moving the moment one comes in — "像 notification 这样，只要一 send，
 * 对方收到的话，就会跳" — while nothing else on the screen reads again).
 *
 * It is one of the open's reads and every pull's (tracked: the pull's dot waits for it), shown from the phone's kept
 * answer meanwhile. Between pulls it moves by itself: the database tells the login, on its own private channel
 * (own-channel.ts), that the unread messages of their own chats moved (mig 20270103010000), and a moment after that the
 * figure is read again SILENTLY: no dot, no other read. It never listens to the table itself: for one open app that did,
 * Supabase asked the database nine times a second whether anything had changed (2027-01-02). It also reads it again on
 * coming back to the app and on leaving the CRM, where the member read their chats; and where the channel is not heard,
 * every five minutes. Out of sight nothing is read. Only the latest answer is kept, so a slow read never puts back an
 * older figure.
 *
 * `fixture`: the design preview's figure (the prototype's 4); nothing is read or listened to there.
 */
export function useCrmUnread({ enabled, live, ready, source, gen, track, account, onCrm, fixture }: {
  /** The account holds CRM · View (Today's button on a phone, Profile's row everywhere): nothing is read or listened to otherwise. */
  enabled: boolean;
  /** The live app on real data. */
  live: boolean;
  /** The phone's kept answers are loaded (the app asks for nothing before). */
  ready: boolean;
  source: RevenueSource;
  gen: number;
  track: TrackRead;
  /** The signed-in login: the channel is theirs. */
  account: string;
  /** The CRM is the page open now: leaving it reads the figure again. */
  onCrm: boolean;
  fixture?: number;
}): number | null {
  const [count, setCount] = useState<number | null>(null);
  const on = enabled && live && ready && !!source.crmUnread;
  const latest = useRef(0);
  /** Asked and not answered yet. */
  const owed = useRef(0);
  const read = useCallback((tracked: boolean, forGen: number) => {
    if (!source.crmUnread) return;
    const mine = ++latest.current;
    owed.current++;
    const answer = source.crmUnread();
    void (tracked ? track(forGen, answer) : settleRead(answer)).then(r => {
      owed.current--;
      if (mine === latest.current && r.ok) setCount(r.data);
    });
  }, [source, track]);

  // What the phone kept from the last open, at once — the read below replaces it.
  useEffect(() => {
    if (!on) return;
    const kept = source.peek?.<number>(ask.crmUnread());
    if (typeof kept === "number") setCount(c => c ?? kept);
  }, [on, source]);

  // The open, and every pull.
  useEffect(() => {
    if (on) read(true, gen);
  }, [on, gen, read]);

  // Live: told that their own chats' unread moved (a message in, a chat read, a chat handed on), the figure is read again.
  useEffect(() => {
    if (!on) return;
    const seen = () => document.visibilityState === "visible";
    let timer: ReturnType<typeof setTimeout> | undefined;
    let late: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => read(false, -1), LIVE_SETTLE_MS); };
    let heard = false;
    let before = false;
    const leave = listenToOwn(account, {
      hear: news => { if (news === "crm" && seen()) soon(); },
      // Lost and heard again: nobody knows what was said in between.
      heard: now => {
        clearTimeout(late);
        if (now && before) late = setTimeout(() => { if (seen()) read(false, -1); }, Math.random() * BACK_MS);
        heard = now;
        before ||= now;
      },
    });
    const clock = setInterval(() => { if (!heard && seen() && !owed.current) read(false, -1); }, DEAF_MS);
    // Back in the app: whatever came while it slept (a phone's page stops listening in the background).
    const back = () => { if (seen()) soon(); };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(timer);
      clearTimeout(late);
      clearInterval(clock);
      document.removeEventListener("visibilitychange", back);
      leave();
    };
  }, [on, account, read]);

  // Out of the CRM: the chats just read leave the figure.
  const wasOnCrm = useRef(onCrm);
  useEffect(() => {
    if (wasOnCrm.current && !onCrm && on) read(false, -1);
    wasOnCrm.current = onCrm;
  }, [onCrm, on, read]);

  return fixture ?? (on ? count : null);
}
