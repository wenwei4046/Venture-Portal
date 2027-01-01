"use client";

import { useRef } from "react";

/**
 * Whether what a screen shows is to be read (2027-01-02): from the moment such a screen is opened, and until `key` changes — the next
 * pull, another person, another sub-department —, when the screen that is open decides afresh. Left and opened again in between, it is
 * not read twice.
 */
export function useWanted(open: boolean, key: string): boolean {
  const wanted = useRef<string | null>(null);
  if (open) wanted.current = key;
  return wanted.current === key;
}
