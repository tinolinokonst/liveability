"use client"

import { useEffect, useRef, useState, type ReactNode } from 'react'
import SiteHeader from '@/components/SiteHeader'
import { useFeatureFlags } from '@/components/FeatureFlags'
import FlatHouse from './FlatHouse'
import { createScrollStops } from './scrollStops'
import { trackStops } from './trackStops'
import type { SceneHandle } from './scene'
import styles from './home3d.module.css'

// Side navigation; `stop` is the section's position on the page
const STOP_LINKS = [
  { id: 'start', stop: 0, label: 'Start' },
  { id: 'air', stop: 3, label: 'Air and noise' },
  { id: 'around', stop: 4, label: 'Getting around' },
  { id: 'daily', stop: 5, label: 'Daily life' },
  { id: 'risks', stop: 6, label: 'Risks' },
  { id: 'money', stop: 7, label: 'Monthly budget' },
  { id: 'sources', stop: 8, label: 'Sources' },
  { id: 'home', stop: 9, label: 'Find home' },
]

/**
 * - static: the drawn house, no 3D (the server HTML, no usable WebGL, or the
 *   visitor's browser asks sites to save data)
 * - restored: loading, but the page opened further down (back button), so the
 *   house would only flash up before the scene replaces it
 * - ready: the scene is drawing
 */
type SceneState = 'static' | 'restored' | 'ready'

/** Data saver is on (Chrome and Edge on Android; other browsers don't say) */
const savesData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData

/** Runs `fn` once the page has painted and the browser is idle; returns a cancel function */
function afterFirstPaint(fn: () => void): () => void {
  let cancelled = false
  requestAnimationFrame(() => setTimeout(() => {
    const run = () => { if (!cancelled) fn() }
    // Safari has no requestIdleCallback
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 800 })
    else setTimeout(run, 50)
  }))
  return () => { cancelled = true }
}

/**
 * The client side of the 3D homepage: header, side navigation, and the scene
 * behind the server-rendered sections passed in as children.
 */
export default function Home3DShell({ children }: { children: ReactNode }) {
  const { us } = useFeatureFlags()
  const root = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<SceneState>('static')
  // Bumped when the visitor changes their motion setting, to start over
  const [run, setRun] = useState(0)

  useEffect(() => {
    if (!root.current || !stage.current || !view.current || !labels.current) return
    const rootEl = root.current, viewEl = view.current, stageEl = stage.current, labelsEl = labels.current
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const restart = () => setRun(n => n + 1)
    motion.addEventListener('change', restart)

    const stops = createScrollStops(rootEl, viewEl, motion.matches)
    const stopTracking = trackStops(stops.inView)
    let scene: SceneHandle | null = null, canvas: HTMLCanvasElement | null = null
    const abort = new AbortController()

    // Until the scene runs its own loop, scrolling paints the text directly
    const onScroll = () => { if (!scene) stops.paint(stops.progress()) }
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    const skip3D = savesData()
    if (!skip3D && stops.progress() > 0.5) setState('restored')

    const dropScene = () => {
      scene?.dispose(); scene = null
      canvas?.remove(); canvas = null
    }
    const fallBack = () => { dropScene(); setState('static'); onScroll() }

    const cancelLoad = skip3D ? () => {} : afterFirstPaint(() => {
      import('./scene').then(async ({ createScene }) => {
        if (abort.signal.aborted) return
        // A new element every time: a disposed context can't be revived
        canvas = document.createElement('canvas')
        canvas.className = styles.canvas
        stageEl.prepend(canvas)
        scene = await createScene(canvas, {
          us, reduced: motion.matches, view: viewEl, labels: labelsEl, page: rootEl, signal: abort.signal,
          progress: stops.progress, onFrame: stops.paint, onLost: fallBack,
        })
        setState('ready') // the first frame is already drawn
      }).catch(() => {
        // No WebGL, or the chunk didn't load: the page works without the scene
        if (!abort.signal.aborted) fallBack()
      })
    })

    return () => {
      abort.abort()
      cancelLoad()
      dropScene()
      stopTracking()
      stops.dispose()
      window.removeEventListener('scroll', onScroll)
      motion.removeEventListener('change', restart)
      setState('static')
    }
  }, [us, run])

  return (
    <div ref={root} className={styles.root} data-scene={state}>
      <SiteHeader />

      <div ref={stage} className={styles.stage} aria-hidden="true">
        <div ref={view} className={styles.view}>
          <FlatHouse className={styles.house} />
        </div>
        <div ref={labels} className={styles.labels} />
        <div className={styles.scrim} />
      </div>

      <div className={styles.stops}>
        <nav aria-label="Sections">
          {STOP_LINKS.map(({ id, stop, label }) => (
            <a key={id} href={`#${id}`} data-stop-link={stop}><span>{label}</span></a>
          ))}
        </nav>
      </div>

      {children}
    </div>
  )
}
