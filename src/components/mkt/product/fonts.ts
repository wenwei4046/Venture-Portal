import { Archivo, Merriweather, Outfit, Poppins } from 'next/font/google'

/**
 * The faces a product's story is set in on the POS's tablets (Marketing View v2, 2026-12-27 — note 15): 2990's Merriweather,
 * Poppins and Archivo Black, Carres's Outfit. Hung on the Product page alone, and downloaded as a story is drawn.
 */
const serif = Merriweather({ subsets: ['latin'], weight: ['300', '400'], variable: '--font-pv-serif', display: 'swap', preload: false })
const words = Poppins({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-pv-words', display: 'swap', preload: false })
const mark = Archivo({ subsets: ['latin'], weight: '900', variable: '--font-pv-mark', display: 'swap', preload: false })
const carres = Outfit({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-pv-carres', display: 'swap', preload: false })
export const STORY_FACES = [serif, words, mark, carres].map(f => f.variable).join(' ')
