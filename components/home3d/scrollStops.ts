import { PORTRAIT_QUERY } from './layout'

// Turns the scroll position into "stops" and fades the text panels to match.
// Works without WebGL: the scene only reads progress() and calls paint().

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const smooth = (x: number, a: number, b: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** How visible panel i is at position k */
const opacityAt = (i: number, k: number) => 1 - smooth(Math.abs(k - i), 0.27, 0.44)

export interface ScrollStops {
  /** Scroll position in stops: 0 = first section, 2.5 = halfway from the third to the fourth */
  progress: () => number
  /** Show panels and mark the side navigation for position k */
  paint: (k: number) => void
  /** The section whose text is readable on screen now, or -1 between two sections */
  inView: () => number
  dispose: () => void
}

/**
 * `root` holds the [data-stop] sections (each with a [data-panel]) and the
 * [data-stop-link] navigation; `view` is as tall as a pinned section.
 */
export function createScrollStops(root: HTMLElement, view: HTMLElement, reduced: boolean): ScrollStops {
  const sections = [...root.querySelectorAll<HTMLElement>('[data-stop]')]
  const panels = sections.map(s => s.querySelector<HTMLElement>('[data-panel]')!)
  const links = [...root.querySelectorAll<HTMLAnchorElement>('[data-stop-link]')]
  const abort = new AbortController(), { signal } = abort

  // The scroll position that centres each section's pinned text. Always taken
  // from the section itself, never from the page's end: the footer comes after.
  let centers: number[] = []
  const measure = () => {
    const vh = view.clientHeight
    centers = sections.map((s, i) => {
      const r = s.getBoundingClientRect()
      return i ? r.top + scrollY + (r.height - vh) / 2 : 0
    })
  }
  const progress = () => {
    const y = scrollY; let i = 0
    while (i < centers.length - 2 && y > centers[i + 1]) i++
    return i + clamp01((y - centers[i]) / (centers[i + 1] - centers[i]))
  }

  let arriving = -1 // panel being scrolled to because it took focus
  const paint = (k: number) => {
    const actual = progress()
    panels.forEach((p, i) => {
      const o = opacityAt(i, k).toFixed(3)
      if (p.style.opacity !== o) { p.style.opacity = o; p.style.pointerEvents = +o > 0.5 ? 'auto' : 'none' }
      // Scrolled away from a focused link: let go of it, so Enter can't press
      // something invisible. Tab carries on from the same place.
      const focused = document.activeElement
      if (i !== arriving && opacityAt(i, actual) === 0 && focused instanceof HTMLElement && p.contains(focused)) focused.blur()
    })
    const current = String(Math.round(k))
    for (const a of links) {
      if (a.dataset.stopLink === current) a.setAttribute('aria-current', 'step')
      else a.removeAttribute('aria-current')
    }
  }

  // From the scroll position, not the painted opacity, which trails it slightly
  const inView = () => {
    const k = progress(), i = Math.round(k)
    if (opacityAt(i, k) <= 0.5) return -1
    // The last section keeps its position while the footer scrolls it away
    const { top, bottom } = panels[i].getBoundingClientRect(), middle = (top + bottom) / 2
    return middle > 0 && middle < innerHeight ? i : -1
  }

  const goTo = (i: number, behavior: ScrollBehavior) => scrollTo({ top: centers[i], behavior })
  for (const a of links) {
    a.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      goTo(Number(a.dataset.stopLink), reduced ? 'instant' : 'smooth')
    }, { signal })
  }
  // Tabbing into a panel that is faded out brings it on screen
  panels.forEach((p, i) => p.addEventListener('focusin', () => {
    if (opacityAt(i, progress()) > 0.5) return
    arriving = i
    // after the browser's own scroll-into-view for the focused link
    requestAnimationFrame(() => { goTo(i, 'instant'); requestAnimationFrame(() => { arriving = -1 }) })
  }, { signal }))

  measure()
  addEventListener('resize', measure, { signal })
  matchMedia(PORTRAIT_QUERY).addEventListener('change', measure, { signal })
  const observer = new ResizeObserver(measure)
  observer.observe(root)

  return { progress, paint, inView, dispose: () => { abort.abort(); observer.disconnect() } }
}
