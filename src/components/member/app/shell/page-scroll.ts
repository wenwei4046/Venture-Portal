"use client";

import { useState, useSyncExternalStore } from "react";

/**
 * How far the page on screen has scrolled, for the few parts that show it (the user, 2026-12-28: "android 再滑动时有点卡顿").
 * It was the app's own state, so the first pixel of every scroll, and the way back to the top, drew the whole app again
 * and the page stood still under the finger. Kept here, only what reads it is drawn again.
 */
export interface PageScroll {
  /** Off its top: the header's line. */
  scrolled: boolean;
  /** Past Profile's card: its small header. */
  compact: boolean;
}
export interface PageScrollStore {
  get: () => PageScroll;
  /** The page's `scrollTop`; 0 for a page just opened. */
  to: (top: number) => void;
  subscribe: (fn: () => void) => () => void;
}

const TOP: PageScroll = { scrolled: false, compact: false };

export function pageScrollStore(): PageScrollStore {
  let now = TOP;
  const readers = new Set<() => void>();
  return {
    get: () => now,
    to: top => {
      const scrolled = top > 4, compact = top > 110;
      if (scrolled === now.scrolled && compact === now.compact) return;
      now = { scrolled, compact };
      readers.forEach(fn => fn());
    },
    subscribe: fn => { readers.add(fn); return () => { readers.delete(fn); }; },
  };
}

export const usePageScrollStore = () => useState(pageScrollStore)[0];

/** One fact of it; the reader is drawn again only when that fact changes. */
export const usePageScroll = (store: PageScrollStore, pick: (p: PageScroll) => boolean): boolean =>
  useSyncExternalStore(store.subscribe, () => pick(store.get()), () => pick(TOP));
