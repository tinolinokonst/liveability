// Breakpoints the scene and home3d.module.css share. The camera's framing and
// the text layout switch together, so keep these equal to the CSS.

/** Text below the scene instead of beside it */
export const PORTRAIT_QUERY = '(max-aspect-ratio: 85/100)'
/** Between portrait and widescreen: the camera sees a little more */
export const MID_QUERY = '(max-aspect-ratio: 135/100)'
/** The scene moves further out to clear the text */
export const NARROW_QUERY = '(max-width: 1099px)'
/** A phone on its side: the header covers a good part of the screen */
export const SHORT_QUERY = '(min-aspect-ratio: 86/100) and (max-height: 500px)'
