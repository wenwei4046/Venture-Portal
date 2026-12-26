// Everything on Marketing's pages that moves asks this first. (The springs and folds from InHub's js/motion.js that stood
// here went with the calendar that used them, 2026-12-27.)

/** The system asks for less movement — whether or not anybody is looking. */
export const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
