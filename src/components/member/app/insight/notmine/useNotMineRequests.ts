"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MemberReadContext } from "@/lib/member/types";
import { openNotMineOn, type NotMineRequest } from "@/lib/member/not-mine-requests";
import { settleRead, type RevenueSource } from "../../source";

/**
 * Not my order's state (2026-11-14): the requests the member sent — brought by the app's open (`opened`, 2027-01-02; read
 * here when it did not), read again on every pull and whenever HR's answer reaches the bell (`signal`), never kept on the
 * phone. A request sent or withdrawn here replaces itself in the list at once.
 */
export function useNotMineRequests({ source, opened, on, context, gen, signal }: {
  source: RevenueSource;
  /** The member's own, as the page brought them (lib/member/opening.ts); none in a view that does not show them. */
  opened?: NotMineRequest[];
  /** The live app, ready to read (not the preview's demo). */
  on: boolean;
  /** View as: the viewed member's, read only. */
  context?: MemberReadContext;
  /** Pull to refresh: read again. */
  gen: number;
  /** Changes when HR's answer comes in: read again. */
  signal: string;
}): {
  list: NotMineRequest[] | null;
  error: string | null;
  /** One request, by id. */
  find: (id: string) => NotMineRequest | null;
  /** The request still with HR on a bill. */
  onBill: (orderId: string) => NotMineRequest | null;
  /** A request as it now stands, after a send or a withdrawal. */
  put: (r: NotMineRequest) => void;
} {
  const [list, setList] = useState<NotMineRequest[] | null>(opened ?? null);
  const [error, setError] = useState<string | null>(null);
  const staff = context?.staffId;
  const sub = context?.subDepartmentId;

  // The open's own read is the page's: left out once, while nothing has moved since. Everything else is asked for here.
  const brought = !!opened;
  const open = useRef(brought && !staff ? `${gen}|${signal}` : null);
  useEffect(() => {
    if (!brought) open.current = null;
    if (!on || !source.notMineRequests) return;
    const asOpened = open.current === `${gen}|${signal}` && !staff;
    open.current = null;
    if (asOpened) return;
    let live = true;
    void settleRead(source.notMineRequests(staff && sub ? { staffId: staff, subDepartmentId: sub } : undefined)).then(res => {
      if (!live) return;
      if (res.ok) { setList(res.data); setError(null); } else setError(res.error);
    });
    return () => { live = false; };
  }, [on, source, staff, sub, gen, signal, brought]);

  // Another member viewed (or none): their list is read afresh, never the last one's shown meanwhile.
  const whose = `${staff ?? ""}|${sub ?? ""}`;
  const shown = useRef(whose);
  useEffect(() => {
    if (shown.current === whose) return;
    shown.current = whose;
    setList(null);
    setError(null);
  }, [whose]);

  const put = useCallback((r: NotMineRequest) => {
    setList(current => [r, ...(current ?? []).filter(x => x.id !== r.id)]);
  }, []);
  const find = useCallback((id: string) => list?.find(r => r.id === id) ?? null, [list]);
  const onBill = useCallback((orderId: string) => openNotMineOn(list ?? [], orderId), [list]);
  return { list, error, find, onBill, put };
}
