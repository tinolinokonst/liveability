// The colours used for text and fills, in one place. tailwind.config.ts turns
// them into classes (bg-accent, text-on-accent, text-muted, text-poor) and
// stylesheets read them with theme('colors.accent'). The ratios are WCAG
// contrast; normal text needs 4.5:1.

export const ACCENT = '#f97316'
/** Text and icons on the accent (6.8:1; white is only 2.8:1), and on the solid red */
export const ON_ACCENT = '#0f0f0f'
/** Secondary text: 6.7:1 on a card */
export const MUTED = '#a0a0a0'
/** "Poor" as a fill: bars, dots, map markers, borders */
export const POOR = '#ef4444'
/** "Poor" and errors as text: 5.4:1 or more on every dark background, tinted ones included */
export const POOR_TEXT = '#f87171'

// Rating and status colours that are too dark to read as text on a card
const TEXT_SHADE: Record<string, string> = {
  [POOR]: POOR_TEXT,
  '#a855f7': '#c084fc',
  '#7f1d1d': POOR_TEXT,
}

/** The readable version of a rating or status colour, for text. Fills keep the original. */
export const textColor = (color: string): string => TEXT_SHADE[color] ?? color
