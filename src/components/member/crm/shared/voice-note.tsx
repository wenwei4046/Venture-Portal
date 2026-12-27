"use client";

import { useEffect, useRef, useState } from "react";
import { onlyOneAudio, takeTurn } from "./one-audio";
import { typePx } from "./type";
import { useGone } from "./media-gone";
import { GoneTile } from "./gone-tile";

onlyOneAudio();

/**
 * A voice note drawn as WhatsApp draws one (the owner, 2026-10-14, WhatsApp's voice message beside our audio player):
 * the speaker's round picture with a small mic, a play button, a waveform that fills as it plays (a tap on it jumps
 * there), the time under it. The waveform is a fixed pattern from the note's address — the file is not decoded only to
 * draw it. Later the same day ("語音可以加速播放 1X, 1.25X, 1.5X, 2X"; "畫面改小一點", then "語音氣泡可以稍微大一點點" — 236 px): once it has played the
 * picture becomes the speed — 1× · 1.25× · 1.5× · 2×, a tap for the next — as WhatsApp's does; the speed is kept for the
 * next note. 2026-10-15 ("看起來上下的 ratio 調一下"): the duration sits at the end of the waveform's row, so every part
 * centres on the waveform's line and the time (with "Sent by …") is the bubble's one row under it — it was three rows
 * when somebody else sent it: the controls, the duration alone, then the time.
 */
const BARS = 28;
export const SPEEDS = [1, 1.25, 1.5, 2] as const;
let lastSpeed: number = 1;
function bars(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Array.from({ length: BARS }, () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return 0.25 + ((h >>> 0) % 1000) / 1333; });
}
const clock = (s: number) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
export const nextSpeed = (s: number) => SPEEDS[(SPEEDS.indexOf(s as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
export const speedLabel = (s: number) => `${s}×`;

/**
 * Another view's colours for the same note (Lead View v3, docs/design_handoff_lead_view_v3 › 1. Voice notes: its bubble
 * colours, its muted-brown controls, Figtree). Unset, the CRM's own (`mine` decides). Same sizes, motion and one-at-a-time.
 */
export type VoicePalette = {
  ink: string; dim: string; ring: string; tipBg: string; font: string;
  speedBg: string; avatarBg: string; avatarInk: string; badgeStroke: string;
};

export function VoiceNote({ src, mine, palette, onError }: { src: string; mine?: boolean; palette?: VoicePalette; onError?: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(false);
  const [at, setAt] = useState(0);
  const [dur, setDur] = useState(0);
  const [speed, setSpeed] = useState(lastSpeed);
  const shape = useRef(bars(src));
  // A customer's voice note Meta no longer serves (2026-11-10): the quiet tile, asked once after it fails to load.
  const g = useGone(src);
  /** Seeking to the end once to learn a length the file did not say (Infinity). */
  const probing = useRef(false);
  useEffect(() => { shape.current = bars(src); }, [src]);
  useEffect(() => { if (audio.current) audio.current.playbackRate = speed; }, [speed]);

  const toggle = () => {
    const a = audio.current;
    if (!a) return;
    a.playbackRate = speed;
    // Only one note plays at a time (docs/design_handoff_crm/fixes/voice-and-dates.md): the one playing stops.
    if (a.paused) { takeTurn(a); setStarted(true); void a.play().catch(() => {}); } else a.pause();
  };
  const faster = () => { const s = nextSpeed(speed); lastSpeed = s; setSpeed(s); };
  // Drag to scrub, tap to jump (docs/design_handoff_crm_redesign_v4 › Voice Note Scrub.dc.html, notes/13): the finger is
  // held on the waveform (pointer capture, no page scroll), the dot grows with a ring and a time label follows it; the
  // release plays from there, even if the note was paused — through the play button's own path (takeTurn), so only one
  // note plays. Pressing down on this note while another plays leaves that one playing until the release; dragging the
  // note that plays pauses it while the finger is down.
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number } | null>(null);
  const ratioOf = (e: React.PointerEvent<HTMLSpanElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return r.width > 0 ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0;
  };
  const down = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    const a = audio.current;
    if (!a || !dur || (e.pointerType === "mouse" && e.button !== 0)) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer is gone */ }
    drag.current = { id: e.pointerId };
    if (!a.paused) a.pause();
    setDragging(true);
    setAt(ratioOf(e) * dur);
  };
  const move = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    if (!drag.current || drag.current.id !== e.pointerId) return;
    setAt(ratioOf(e) * dur);
  };
  const up = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.stopPropagation();
    const a = audio.current;
    if (!drag.current || drag.current.id !== e.pointerId) return;
    drag.current = null;
    setDragging(false);
    if (!a) return;
    const to = ratioOf(e) * dur;
    a.currentTime = to;
    setAt(to);
    if (e.type === "pointercancel") return;
    a.playbackRate = speed;
    takeTurn(a); setStarted(true); void a.play()?.catch(() => {});
  };
  const done = dur ? Math.min(1, at / dur) : 0;
  // On your own bubble — the brand's orange since 2026-10-15 (shared/chat-media.ts › MINE_BG) — the controls are white.
  const p = palette;
  const ink = p ? p.ink : mine ? "var(--crm-on)" : "var(--crm-muted)", dim = p ? p.dim : mine ? "rgba(255,255,255,.42)" : "rgba(107,123,140,.35)";
  // The prototype's thumb: 12px, 18px with a 6px ring while dragged (its ring colours).
  const thumb = dragging ? 18 : 12, ringC = p ? p.ring : mine ? "rgba(255,255,255,.25)" : "rgba(111,64,44,.15)";
  // Lead View draws its own px (no Revenue app type scale) in its own face.
  const px = (n: number) => (p ? `${n}px` : typePx(n));
  const tipFont = p ? `600 12px ${p.font}` : `600 ${typePx(12)} var(--font-display-rv), 'Inter Tight', Inter, sans-serif`;

  if (g.gone) return <GoneTile kind="audio" channel={g.gone} style={{ width: "248px", maxWidth: "100%", minHeight: "64px" }} />;
  return (
    // WhatsApp's layout (the owner, 2026-10-15, WhatsApp's voice bubble beside ours: "人 icon 至中（較大），語音 bar 也至中"):
    // play on the left, the waveform in the middle with its duration under it, the speaker's 52px picture on the right
    // centred on the whole bubble (the speed takes its place once played); the bubble's time sits on the duration's line,
    // left of the picture (`mediaOf` › audio: `timeTop` −18px, `inPad` 62px on the right).
    <span style={{ display: "flex", alignItems: "center", gap: "8px", width: "248px", maxWidth: "100%", minHeight: "56px", padding: "2px 0" }}>
      <audio ref={audio} src={src} preload="metadata" onError={onError ?? g.check}
        onLoadedMetadata={e => {
          const a = e.currentTarget, d = a.duration; a.playbackRate = speed;
          if (Number.isFinite(d)) setDur(d);
          // An iPhone's fMP4 note can say Infinity (the prototype's spec): seek far once to read its real length.
          else if (d === Infinity && !probing.current) { probing.current = true; try { a.currentTime = 1e9; } catch { /* not seekable yet */ } }
        }}
        onDurationChange={e => {
          const a = e.currentTarget, d = a.duration;
          if (!Number.isFinite(d)) return;
          setDur(d);
          if (probing.current) { probing.current = false; try { a.currentTime = 0; } catch { /* fine */ } setAt(0); }
        }}
        onTimeUpdate={e => { if (!drag.current && !probing.current) setAt(e.currentTarget.currentTime); }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setAt(0); }} style={{ display: "none" }} />
      <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} style={{ flex: "none", width: "44px", height: "44px", borderRadius: "22px", border: 0, background: "transparent", color: ink, display: "grid", placeItems: "center", cursor: "pointer", padding: 0 }}>
        <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">{playing ? <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /> : <path d="M8 5.5v13l10.5-6.5z" />}</svg>
      </button>
      <span style={{ flex: "1", minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center", paddingTop: "4px" }}>
        {/* The touch area is 44px tall; the bars stay 28px (the prototype). */}
        <span data-voice-track="" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          style={{ position: "relative", height: "44px", display: "flex", alignItems: "center", gap: "2px", cursor: "pointer", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>
          {shape.current.map((v, i) => (
            <span key={i} style={{ flex: "1", height: `${Math.round(v * 28)}px`, minHeight: "3px", borderRadius: "2px", pointerEvents: "none", background: i / BARS < done ? ink : dim }} />
          ))}
          <span style={{ position: "absolute", left: `calc(${done * 100}% - ${thumb / 2}px)`, top: "50%", width: `${thumb}px`, height: `${thumb}px`, marginTop: `-${thumb / 2}px`, borderRadius: "50%", pointerEvents: "none", background: ink, boxShadow: `0 0 0 ${dragging ? 6 : 0}px ${ringC}` }} />
          {dragging && (
            <span style={{ position: "absolute", bottom: "42px", left: `${done * 100}%`, transform: "translateX(-50%)", pointerEvents: "none", padding: "3px 8px", borderRadius: "8px", font: tipFont, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", background: p ? p.tipBg : "var(--crm-ink)", color: "var(--crm-on)", zIndex: 2 }}>{clock(at)} / {clock(dur)}</span>
          )}
        </span>
        <span style={{ height: "14px", marginTop: "-5px", fontSize: px(11), lineHeight: "14px", color: ink, fontVariantNumeric: "tabular-nums" }}>{clock(playing || at || dragging ? at : dur)}</span>
      </span>
      {started
        ? <button type="button" onClick={faster} aria-label={`Speed ${speedLabel(speed)}`} title="Playback speed"
            style={{ flex: "none", width: "52px", height: "30px", borderRadius: "15px", border: 0, background: p ? p.speedBg : mine ? "rgba(255,255,255,.24)" : "var(--crm-muted)", color: "var(--crm-on)", fontSize: px(12), fontWeight: 700, fontFamily: p ? p.font : undefined, display: "grid", placeItems: "center", cursor: "pointer", padding: 0, fontVariantNumeric: "tabular-nums" }}>{speedLabel(speed)}</button>
        : <span style={{ position: "relative", flex: "none", width: "52px", height: "52px", borderRadius: "26px", background: p ? p.avatarBg : mine ? "var(--crm-rust-meta)" : "var(--crm-tint-cold)", display: "grid", placeItems: "center", color: p ? p.avatarInk : mine ? "var(--crm-oxblood)" : "var(--crm-muted)" }}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0v1H5v-1Z" /></svg>
            <span style={{ position: "absolute", left: "-5px", bottom: "-1px", color: ink, display: "grid" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke={p ? p.badgeStroke : mine ? "var(--crm-rust)" : "var(--crm-on)"} strokeWidth="1.2"><path d="M12 2.5a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0v-6a3 3 0 0 0-3-3Z" /><path d="M18 11a6 6 0 0 1-12 0M12 17v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
            </span>
          </span>}
    </span>
  );
}
