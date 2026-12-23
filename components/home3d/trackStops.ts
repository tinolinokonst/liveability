import { HOME_STOPS } from '@/lib/analytics'
import { recordHomeStop } from '@/lib/homeExperiment'

const IN_VIEW_MS = 1000

/**
 * Reports each section that stays in view for a second (home_stop_reached).
 * Sections scrolled past faster don't count, nor does time in a hidden tab.
 * Returns a cleanup function.
 */
export function trackStops(inView: () => number): () => void {
  const abort = new AbortController(), { signal } = abort
  let current = -1, timer: ReturnType<typeof setTimeout> | undefined

  const check = () => {
    const now = document.hidden ? -1 : inView()
    if (now === current) return
    clearTimeout(timer)
    current = now
    if (now >= 0) timer = setTimeout(() => recordHomeStop(HOME_STOPS[now]), IN_VIEW_MS)
  }

  addEventListener('scroll', check, { signal, passive: true })
  addEventListener('resize', check, { signal })
  document.addEventListener('visibilitychange', check, { signal })
  check()

  return () => { abort.abort(); clearTimeout(timer) }
}
