"use client"

// The address report's frame, shared by the Swiss (AddressResults) and US
// (UsResults) reports wherever they render:
// - from 1024px: cards scroll on the left (~55%), the map sits sticky on the
//   right (~45%) at the height of the viewport below the site header;
// - below that: the map is a 220px strip above the cards, tap to expand;
// - a sticky pill nav over the cards, with scroll-spy, and above it a line
//   counting the cards already rated Poor (no score of its own).

import { Children, cloneElement, Fragment, isValidElement, useCallback, useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { Maximize2, Minimize2, Shield, Mountain, Wind, ShoppingBag, Wallet, Star, type LucideIcon } from 'lucide-react'
import { capture } from '@/lib/analytics'
import { PRIORITY_CARDS, setPriorities, usePriorities, type Priority } from '@/lib/priorities'
import { StaggerGrid, StaggerItem } from '../motion'
import { MapCard, ReportMapProvider, useReportMap } from './ReportContext'
import { layerForCard, SECTION_LABEL, type RatedCard, type ReportLayers, type SectionId } from './layers'

const ReportMap = dynamic(() => import('./ReportMap'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse" style={{ backgroundColor: '#1a1a1a' }} />,
})

const DESKTOP_QUERY = '(min-width: 1024px)'
const STRIP_HEIGHT = 220
/** The report's own sections, plus the one built from the visitor's priorities */
type NavId = SectionId | 'priorities'
const NAV_LABEL: Record<NavId, string> = { priorities: 'Your priorities', ...SECTION_LABEL }

const SECTION_ICON: Record<NavId, LucideIcon> = {
  priorities: Star,
  safety: Shield,
  hazards: Mountain,
  environment: Wind,
  daily: ShoppingBag,
  cost: Wallet,
}

export interface ReportSection {
  id: SectionId
  content: React.ReactNode
}

interface ReportLayoutProps {
  /** Above the summary and nav (the Liveability Score banner) */
  top?: React.ReactNode
  /** Cards that carry a Good / Fair / Poor rating; null while they're still loading */
  rated: RatedCard[] | null
  sections: ReportSection[]
  /** Under the last section */
  footer?: React.ReactNode
  center: { lat: number; lng: number }
  basemap: 'ch' | 'us'
  layers: ReportLayers
}

export default function ReportLayout(props: ReportLayoutProps) {
  return (
    <ReportMapProvider>
      <ReportFrame {...props} />
    </ReportMapProvider>
  )
}

// ─── hooks ───────────────────────────────────────────────────────────────────

/** null until mounted, so the map is only ever created in the slot that's showing */
function useIsDesktop(): boolean | null {
  const [desktop, setDesktop] = useState<boolean | null>(null)
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY)
    const update = () => setDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return desktop
}

/** Height of the site's sticky header (SiteHeader shrinks on scroll, AppHeader doesn't) */
function useHeaderHeight(): number {
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const headers = [...document.querySelectorAll('header')].filter(h => {
      const p = getComputedStyle(h).position
      return p === 'sticky' || p === 'fixed'
    })
    if (!headers.length) return
    const measure = () => setHeight(Math.max(...headers.map(h => h.getBoundingClientRect().height)))
    measure()
    const ro = new ResizeObserver(measure)
    headers.forEach(h => ro.observe(h))
    return () => ro.disconnect()
  }, [])
  return height
}

function useElementHeight<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null)
  const [height, setHeight] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setHeight(el.getBoundingClientRect().height))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, height]
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// ─── frame ───────────────────────────────────────────────────────────────────

function ReportFrame({ top, rated, sections: ownSections, footer, center, basemap, layers }: ReportLayoutProps) {
  const desktop = useIsDesktop()
  const headerH = useHeaderHeight()
  const [navRef, navH] = useElementHeight<HTMLDivElement>()
  const ctx = useReportMap()
  const layer = layerForCard(ctx?.activeCardId ?? null, layers)
  const [expanded, setExpanded] = useState(false)
  const sections = prioritiesFirst(ownSections, usePriorities())

  // Everything that sticks or scrolls into place clears the header (and the nav)
  const vars = {
    '--report-top': `${headerH}px`,
    '--report-nav': `${navH}px`,
  } as React.CSSProperties

  const map = (draggable: boolean) => (
    <ReportMap center={center} basemap={basemap} layer={layer} focusKey={ctx?.focusKey ?? 0} draggable={draggable} />
  )
  const chip = (
    <div
      className="pointer-events-none absolute bottom-2 left-2 z-[1000] rounded-lg px-2.5 py-1 text-[11px] font-medium"
      style={{ backgroundColor: 'rgba(15,15,15,0.85)', border: '1px solid #2a2a2a', color: '#e5e5e5' }}
    >
      {layer?.label ?? 'This address'}
    </div>
  )

  return (
    <div style={vars} className="lg:grid lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] lg:gap-6 lg:items-start">
      <div className="flex min-w-0 flex-col gap-5">
        {top}

        {/* Map strip, under 1024px only. `isolate`: Leaflet's panes (z-index 400+) stay under the sticky header */}
        <div
          className="relative isolate overflow-hidden rounded-xl lg:hidden"
          style={{
            height: expanded ? '65vh' : STRIP_HEIGHT,
            border: '1px solid #2a2a2a',
            backgroundColor: '#1a1a1a',
            transition: 'height 300ms ease-out',
          }}
        >
          {desktop === false && map(expanded)}
          {!expanded && (
            // Taps on the collapsed strip expand it; swipes still scroll the page
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Expand map"
              className="absolute inset-0 z-[1000] cursor-pointer"
            />
          )}
          <button
            type="button"
            onClick={() => setExpanded(e => !e)}
            aria-label={expanded ? 'Collapse map' : 'Expand map'}
            className="absolute right-2 top-2 z-[1001] inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold"
            style={{ backgroundColor: 'rgba(15,15,15,0.85)', border: '1px solid #2a2a2a', color: '#e5e5e5' }}
          >
            {expanded ? <><Minimize2 size={13} /> Collapse</> : <><Maximize2 size={12} /> Expand</>}
          </button>
          {chip}
        </div>

        <PoorSummary rated={rated} />

        <SectionNav navRef={navRef} sections={sections} headerH={headerH} navH={navH} />

        {sections.map(s => {
          const Icon = SECTION_ICON[s.id]
          return (
            <section
              key={s.id}
              id={`section-${s.id}`}
              data-section={s.id}
              aria-labelledby={`section-${s.id}-title`}
              className="flex flex-col gap-3"
              style={{ scrollMarginTop: 'calc(var(--report-top) + var(--report-nav) + 12px)' }}
            >
              <h2 id={`section-${s.id}-title`} className="flex items-center gap-2 pt-1">
                <Icon size={14} style={{ color: '#f97316' }} />
                <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#a0a0a0' }}>
                  {NAV_LABEL[s.id]}
                </span>
                {s.id === 'priorities' && (
                  <button type="button" onClick={() => setPriorities([])} className="ml-auto shrink-0 whitespace-nowrap text-xs underline underline-offset-2 hover:text-white transition-colors" style={{ color: '#a0a0a0' }}>
                    Standard order
                  </button>
                )}
              </h2>
              {s.content}
            </section>
          )
        })}

        {footer}
      </div>

      {/* Sticky map, 1024px and up */}
      <aside
        className="relative isolate hidden overflow-hidden rounded-xl lg:sticky lg:block"
        aria-label="Map"
        style={{
          top: 'calc(var(--report-top) + 12px)',
          height: 'calc(100vh - var(--report-top) - 24px)',
          border: '1px solid #2a2a2a',
          backgroundColor: '#1a1a1a',
        }}
      >
        {desktop === true && map(true)}
        {chip}
      </aside>
    </div>
  )
}

// ─── priorities ──────────────────────────────────────────────────────────────

/** Cards that need the full width of the column */
const WIDE_CARDS = new Set(['budget'])

type Parent = ReactElement<{ children?: ReactNode }>

/**
 * Takes the wanted cards out of a section's content and files them in `found`.
 * Moved rather than copied: a card's id must stay unique on the page (the map,
 * the Poor chips and the section nav all find cards by it).
 */
function takeCards(node: ReactNode, wanted: ReadonlySet<string>, found: Map<string, ReactNode>): ReactNode {
  if (Array.isArray(node)) return node.map(n => takeCards(n, wanted, found))
  if (!isValidElement(node)) return node
  if (node.type === MapCard) {
    const { id } = node.props as { id: string }
    if (!wanted.has(id)) return node
    found.set(id, node)
    return null
  }
  // Only the plain wrappers the reports use; never inside a card
  if (node.type !== Fragment && node.type !== StaggerGrid && node.type !== StaggerItem) return node
  const parent = node as Parent
  const before = parent.props.children
  const after = takeCards(before, wanted, found)
  if (Children.toArray(after).length === 0) return null
  return Array.isArray(after) ? cloneElement(parent, undefined, ...after) : cloneElement(parent, undefined, after)
}

/** The same sections with the priority cards moved to one of their own at the top */
function prioritiesFirst(sections: ReportSection[], priorities: readonly Priority[]): { id: NavId; content: ReactNode }[] {
  if (!priorities.length) return sections
  const ids = priorities.flatMap(p => PRIORITY_CARDS[p])
  const wanted = new Set(ids)
  const found = new Map<string, ReactNode>()
  const rest = sections
    .map(s => ({ id: s.id as NavId, content: takeCards(s.content, wanted, found) }))
    .filter(s => s.content !== null)
  const cards = ids.filter(id => found.has(id))
  if (!cards.length) return sections
  const small = cards.filter(id => !WIDE_CARDS.has(id))
  const wide = cards.filter(id => WIDE_CARDS.has(id))
  return [
    {
      id: 'priorities',
      content: (
        <>
          {small.length > 0 && <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 gap-3">{small.map(id => found.get(id))}</StaggerGrid>}
          {wide.map(id => <StaggerItem key={id}>{found.get(id)}</StaggerItem>)}
        </>
      ),
    },
    ...rest,
  ]
}

// ─── summary line ────────────────────────────────────────────────────────────

function PoorSummary({ rated }: { rated: RatedCard[] | null }) {
  const ctx = useReportMap()
  if (!rated || rated.length === 0) return null
  const poor = rated.filter(r => r.poor)

  const jump = (cardId: string) => {
    document.getElementById(`card-${cardId}`)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' })
    ctx?.focusCard(cardId)
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" style={{ color: '#a0a0a0' }}>
      <span>
        <strong style={{ color: poor.length ? '#ef4444' : '#22c55e' }}>{poor.length}</strong> of {rated.length} metrics flagged Poor
      </span>
      {poor.map(p => (
        <button
          key={p.cardId}
          type="button"
          onClick={() => jump(p.cardId)}
          className="rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors hover:border-[#ef4444]"
          style={{ color: '#ef4444', backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}
        >
          {p.label}
        </button>
      ))}
    </div>
  )
}

// ─── section nav ─────────────────────────────────────────────────────────────

function SectionNav({ navRef, sections, headerH, navH }: {
  navRef: React.RefObject<HTMLDivElement | null>
  sections: { id: NavId; content: ReactNode }[]
  headerH: number
  navH: number
}) {
  const [active, setActive] = useState<NavId | null>(sections[0]?.id ?? null)
  // While a nav click is smooth-scrolling, the spy would light up every section it passes
  const lockedUntil = useRef(0)
  const ids = sections.map(s => s.id).join(',')
  const [viewportH, setViewportH] = useState(0)
  useEffect(() => {
    const update = () => setViewportH(window.innerHeight)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  useEffect(() => {
    if (!viewportH) return
    const els = ids.split(',').map(id => document.getElementById(`section-${id}`)).filter((e): e is HTMLElement => !!e)
    if (!els.length) return
    const visible = new Set<string>()
    const pick = () => {
      if (Date.now() < lockedUntil.current) return
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      if (atBottom) { setActive(els[els.length - 1].dataset.section as NavId); return }
      const first = els.find(e => visible.has(e.id))
      if (first) setActive(first.dataset.section as NavId)
    }
    // A 2px trip-line just under the nav: the section crossing it is the one
    // being read. In the gap between two sections nothing crosses, and the
    // last one stays lit.
    const line = Math.round(headerH + navH + 24)
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) visible.add(e.target.id)
        else visible.delete(e.target.id)
      }
      pick()
    }, { rootMargin: `-${line}px 0px -${Math.max(0, viewportH - line - 2)}px 0px` })
    els.forEach(e => io.observe(e))
    window.addEventListener('scroll', pick, { passive: true })
    return () => { io.disconnect(); window.removeEventListener('scroll', pick) }
  }, [ids, headerH, navH, viewportH])

  // Keep the active pill in view when the bar scrolls sideways (mobile)
  const pillRefs = useRef<Partial<Record<NavId, HTMLButtonElement | null>>>({})
  useEffect(() => {
    const bar = navRef.current?.querySelector<HTMLElement>('[data-pill-bar]')
    const pill = active ? pillRefs.current[active] : null
    if (!bar || !pill) return
    const left = pill.offsetLeft - 8
    const right = pill.offsetLeft + pill.offsetWidth + 8
    if (left < bar.scrollLeft) bar.scrollTo({ left, behavior: 'smooth' })
    else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollTo({ left: right - bar.clientWidth, behavior: 'smooth' })
  }, [active, navRef])

  const go = useCallback((id: NavId) => {
    setActive(id)
    lockedUntil.current = Date.now() + 900
    capture('section_nav_clicked', { section: id })
    document.getElementById(`section-${id}`)?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  }, [])

  if (sections.length < 2) return null

  return (
    <div
      ref={navRef}
      // Under the site header (AppHeader is z-10), over the cards
      className="sticky z-[9] -mx-1 px-1 py-2"
      style={{ top: 'var(--report-top)', backgroundColor: 'rgba(15,15,15,0.92)', backdropFilter: 'blur(8px)' }}
    >
      <nav aria-label="Report sections">
        <div data-pill-bar className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {sections.map(s => {
            const on = s.id === active
            return (
              <button
                key={s.id}
                ref={el => { pillRefs.current[s.id] = el }}
                type="button"
                onClick={() => go(s.id)}
                aria-current={on ? 'true' : undefined}
                className="shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors"
                style={{
                  backgroundColor: on ? '#f97316' : '#1a1a1a',
                  color: on ? '#ffffff' : '#a0a0a0',
                  border: `1px solid ${on ? '#f97316' : '#2a2a2a'}`,
                }}
              >
                {NAV_LABEL[s.id]}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
