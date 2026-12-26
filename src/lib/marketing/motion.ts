// Everything on Marketing's pages that moves asks here first. (The springs and folds from InHub's js/motion.js went with the
// calendar that used them, 2026-12-27.)

/** No movement: the system asks for less, or nobody is looking. */
export const calm = () => typeof window === 'undefined' || document.hidden || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** The system asks for less movement — whether or not anybody is looking. */
export const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
