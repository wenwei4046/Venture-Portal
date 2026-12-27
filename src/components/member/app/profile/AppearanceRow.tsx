"use client";

import type { Appearance } from "../look";
import s from "./profile.module.css";

const CHOICES: [Appearance, string][] = [["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]];

/** Settings › Appearance (2026-12-27): IR's light and dark. Automatic follows the phone. */
export default function AppearanceRow({ value, onPick }: { value: Appearance; onPick: (next: Appearance) => void }) {
  return (
    <div className={s.look} role="group" aria-label="Appearance">
      {CHOICES.map(([key, label]) => (
        <button key={key} className={`${s.lookBtn} ${key === value ? s.lookOn : ""}`} aria-pressed={key === value} onClick={() => onPick(key)}>{label}</button>
      ))}
    </div>
  );
}
