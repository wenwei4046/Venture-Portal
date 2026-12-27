// The record player's own small tune (Marketing View v2, note 03; the prototype's, note for note): soft, made in the browser,
// and only after somebody pressed the player. It rests while the page is hidden. No sound here: they dance all the same.

const STEP = 0.24
const CHORDS = [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 5]]
const TUNE = [12, 0, 16, 0, 19, 16, 14, 0, 12, 0, 16, 19, 21, 0, 19, 0, 17, 0, 16, 0, 12, 14, 16, 0, 14, 0, 19, 0, 17, 16, 14, 0]

/** Starts it; what comes back stops it. */
export function playTune(): () => void {
  const Air = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext)
  if (!Air) return () => {}
  try {
    const a = new Air()
    const out = a.createGain()
    const soft = a.createBiquadFilter()
    out.gain.value = 0.15
    soft.type = 'lowpass'
    soft.frequency.value = 1700
    out.connect(soft)
    soft.connect(a.destination)
    const note = (n: number, at: number, long: number, loud: number, type: OscillatorType) => {
      const o = a.createOscillator()
      const g = a.createGain()
      o.type = type
      o.frequency.value = 261.63 * 2 ** (n / 12)
      g.gain.setValueAtTime(0, at)
      g.gain.linearRampToValueAtTime(loud, at + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, at + long)
      o.connect(g)
      g.connect(out)
      o.start(at)
      o.stop(at + long + 0.05)
    }
    let n = 0
    let next = a.currentTime + 0.08
    const more = () => {
      while (next < a.currentTime + 0.8) {
        const c = CHORDS[Math.floor(n / 8) % 4]
        const k = n % 8
        if (k === 0 || k === 5) note(c[0] - 12, next, 0.8, 0.7, 'triangle')
        if (k === 2 || k === 6) for (const v of c.slice(1)) note(v, next, 0.3, 0.16, 'triangle')
        const m = TUNE[n % 32]
        if (m) note(m, next, 0.55, 0.3, 'sine')
        n++
        next += k % 2 ? STEP * 0.86 : STEP * 1.14
      }
    }
    more()
    const timer = setInterval(more, 250)
    const turned = () => void (document.hidden ? a.suspend() : a.resume()).catch(() => undefined)
    document.addEventListener('visibilitychange', turned)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', turned)
      void a.close().catch(() => undefined)
    }
  } catch {
    return () => {}
  }
}
