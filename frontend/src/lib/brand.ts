/** Product identity — change the name here. */
export const BRAND = {
  name: 'RequestHub',
  tagline: 'Every service request, one hub.',
  description: 'Raise, track and resolve service requests — with SLAs, dashboards and AI assistance built in.',
} as const;

/** React brand palette (react.dev). */
export const PALETTE = {
  ink: '#23272F', // dark surfaces, headings
  inkDeep: '#16181D',
  inkSoft: '#343A46',
  cyan: '#61DAFB', // React cyan — accents on dark only
  cyanSoft: '#58C4DC',
  blue: '#087EA4', // accessible on white (links, primary buttons)
  blueDark: '#0A6A8A', // ≥ 4.5:1 on canvas and white — used for text-coloured primary
  blueDeep: '#085570',
  canvas: '#F6F7F9',
  line: '#E4E7EC',
  muted: '#5E687E',
  onDark: '#EBECF0',
  onDarkMuted: '#99A1B3',
} as const;
