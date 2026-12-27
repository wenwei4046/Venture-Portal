"use client";
/**
 * IR's simpler phone CRM (2026-12-27, the owner: "UI 帮我简化" → "做进 app … 手机版 Insight、All figures、Inbox、聊天"): the
 * same view models and taps, fewer boxes and figures at once. RevenueApp says so around the CRM on IR's view alone — Fair
 * and DC draw these screens as they always have. A context rather than the look on <html> (app/look.ts), which is set
 * after the first drawing: the CRM would open on its old screens for a moment. The screens: ir-insight.tsx,
 * ir-inbox.tsx; the chat's is in crm.module.css.
 */
import { createContext, useContext } from "react";

export const IrSimple = createContext(false);
export const useIrSimple = () => useContext(IrSimple);
