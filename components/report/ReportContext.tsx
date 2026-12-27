"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { capture } from '@/lib/analytics'

// Hover has to rest on a card this long before the map moves, so sweeping the
// pointer across the grid doesn't fly the map around (or request hazard-map
// tiles from geodienste.ch, which allows ~10 requests a minute)
const HOVER_DWELL_MS = 300
// After the pointer leaves the card, how long until the map goes back to its
// default view. Longer than the dwell, so moving to the next card goes straight
// there, and long enough to reach the map itself, which keeps the layer.
const LEAVE_MS = 450
/** On the report map's container: the pointer being there counts as still on the card */
export const REPORT_MAP_ATTR = 'data-report-map'

interface ReportMapState {
  /** The card the map is showing; null = the default view */
  activeCardId: string | null
  /** Bumps on every focus, so focusing the same card again refits the map */
  focusKey: number
  /** Tap, click or keyboard focus: move now */
  focusCard: (id: string) => void
  /** Mouse hover: move after a short dwell */
  hoverCard: (id: string) => void
  leaveCard: (id: string) => void
}

const ReportMapContext = createContext<ReportMapState | null>(null)

export function useReportMap() {
  return useContext(ReportMapContext)
}

export function ReportMapProvider({ children }: { children: React.ReactNode }) {
  const [focus, setFocus] = useState<{ id: string | null; key: number }>({ id: null, key: 0 })
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<string | null>(null)
  const lastCaptured = useRef<string | null>(null)
  const focusedId = useRef<string | null>(null)

  const focusCard = useCallback((id: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    pending.current = null
    focusedId.current = id
    setFocus(f => ({ id, key: f.key + 1 }))
    if (lastCaptured.current !== id) {
      lastCaptured.current = id
      capture('map_layer_focused', { cardId: id })
    }
  }, [])

  // Called on every pointer move over a card: only (re)start the dwell for a new card
  const hoverCard = useCallback((id: string) => {
    if (pending.current === id || focusedId.current === id) return
    if (timer.current) clearTimeout(timer.current)
    pending.current = id
    timer.current = setTimeout(() => focusCard(id), HOVER_DWELL_MS)
  }, [focusCard])

  const leaveCard = useCallback((id: string) => {
    if (pending.current !== id) return
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    pending.current = null
  }, [])

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

  // Back to the default view once the mouse has left the focused card. Watched
  // on the page rather than with onPointerLeave: a modal opening over the card,
  // or the card scrolling away, would otherwise strand its layer. A card the
  // mouse was never on (keyboard, a "Poor" chip, touch) keeps the map.
  useEffect(() => {
    if (focus.id === null) return
    const card = document.getElementById(`card-${focus.id}`)
    let entered = card?.matches(':hover') ?? false
    let leaving: ReturnType<typeof setTimeout> | null = null
    const stay = () => { if (leaving) clearTimeout(leaving); leaving = null }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY) || !(e.target instanceof Element)) return
      if (card?.contains(e.target)) { entered = true; stay(); return }
      if (e.target.closest(`[${REPORT_MAP_ATTR}], [role="dialog"]`)) { stay(); return }
      if (!entered || leaving) return
      leaving = setTimeout(() => {
        focusedId.current = null
        setFocus(f => ({ id: null, key: f.key + 1 }))
      }, LEAVE_MS)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { stay(); window.removeEventListener('pointermove', onMove) }
  }, [focus])

  const value = useMemo<ReportMapState>(
    () => ({ activeCardId: focus.id, focusKey: focus.key, focusCard, hoverCard, leaveCard }),
    [focus, focusCard, hoverCard, leaveCard],
  )
  return <ReportMapContext.Provider value={value}>{children}</ReportMapContext.Provider>
}

/**
 * Wraps one report card: hovering it (mouse) or tapping, clicking or tabbing
 * to it points the report map at its layer. The card's own click (its modal)
 * still happens as before. Fills its grid cell like the card did.
 */
export function MapCard({ id, children }: { id: string; children: React.ReactNode }) {
  const ctx = useReportMap()
  const active = ctx?.activeCardId === id
  return (
    <div
      id={`card-${id}`}
      data-card-id={id}
      data-map-active={active || undefined}
      className="report-card h-full [&>*]:h-full"
      // Real movement only: when the page scrolls under a resting cursor the
      // browser sends hover events with no movement, and the card that drifts
      // under it shouldn't take the map (or log an event)
      onPointerMove={e => {
        if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return
        ctx?.hoverCard(id)
      }}
      onPointerLeave={e => { if (e.pointerType === 'mouse') ctx?.leaveCard(id) }}
      // React events bubble out of portals: ignore clicks inside the card's own modal
      onClickCapture={e => { if (e.currentTarget.contains(e.target as Node)) ctx?.focusCard(id) }}
      onFocusCapture={e => { if (e.target === e.currentTarget.firstElementChild) ctx?.focusCard(id) }}
    >
      {children}
    </div>
  )
}
