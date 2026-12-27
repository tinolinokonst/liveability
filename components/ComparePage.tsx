"use client"

// Compare 2–4 saved street addresses side by side (/compare?ids=a,b,c).
//
// Data, cheapest first:
// - Swiss addresses: the report stored when the address was saved (0 calls).
// - US addresses saved with a report (from 2026-12-07): that report (0 calls).
// - Older US addresses: live, from the same /api/us/* endpoints as the report
//   cards, at most two addresses at a time, kept in memory for the session
//   (lib/usReport.ts), so toggling an address off and on doesn't refetch.
// Refresh re-runs one address's report live and stores it; one at a time.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { ArrowLeft, Check, Info, RefreshCw } from 'lucide-react'
import AppHeader from './AppHeader'
import { APP_WIDTH } from './appLayout'
import { useFeatureFlags } from './FeatureFlags'
import { SignupButtons, SignupPromptProvider, useSignupPrompt } from './SignupPrompt'
import { bestOf, COMPARE_US_KEYS, ROWS, usCell, type Cell, type RowDef, type UsSource } from './compareRows'
import { SECTION_LABEL, type SectionId } from './report/layers'
import { createClient } from '@/lib/supabase'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import { clearPendingAction, getPendingAction } from '@/lib/guest'
import { fetchFullMetrics, losesOsmData } from '@/lib/metrics'
import { nearestNeighborhood } from '@/lib/neighborhoods'
import {
  fetchSavedAddresses,
  isComparable,
  isUsArea,
  updateSavedAddressMetrics,
  updateSavedUsReport,
  type SwissSavedAddress,
  type UsSavedArea,
} from '@/lib/savedAddresses'
import { ALL_US_REPORT_KEYS, createQueue, fetchUsReport } from '@/lib/usReport'
import { usStateByAbbr } from '@/lib/usStates'
import type { AddressMetrics, SavedAddress } from '@/lib/types'

export const MAX_COMPARE = 4
const STALE_DAYS = 90
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** At most two addresses' live fetches at once (US loads and refreshes), across the whole page */
const fetchQueue = createQueue(2)

export function parseIds(raw: string | null): string[] {
  return [...new Set((raw ?? '').split(',').map(s => s.trim()).filter(s => UUID.test(s)))].slice(0, MAX_COMPARE)
}

type Column =
  | { id: string; country: 'CH'; saved: SwissSavedAddress; metrics: AddressMetrics }
  | { id: string; country: 'US'; saved: UsSavedArea; us: UsSource }

/** When the shown data was fetched; null for live data */
function asOf(c: Column): string | null {
  if (c.country === 'CH') return c.metrics.fetchedAt ?? c.saved.created_at
  return c.us.live ? null : c.saved.metrics.report?.fetchedAt ?? null
}

function columnFor(saved: SavedAddress, live: Map<string, UsSource>): Column {
  if (isUsArea(saved)) {
    const report = saved.metrics.report
    const us: UsSource = live.get(saved.id) ?? (report ? { data: report.data, limited: [], unavailable: [], live: false } : { data: {}, limited: [], unavailable: [], live: true })
    return { id: saved.id, country: 'US', saved, us }
  }
  const s = saved as SwissSavedAddress
  return { id: s.id, country: 'CH', saved: s, metrics: s.metrics }
}

function cellFor(row: RowDef, c: Column): Cell | null {
  if (c.country === 'CH') return row.ch ? row.ch(c.metrics) : null
  return row.us ? usCell(row, c.us) : null
}

// ─── cells ───────────────────────────────────────────────────────────────────

function CellView({ cell, best }: { cell: Cell | null; best: boolean }) {
  if (!cell) return <span className="text-xs" style={{ color: '#6b6b6b' }}>Not measured</span>
  switch (cell.kind) {
    case 'loading':
      return <span className="block h-4 w-20 rounded animate-pulse" style={{ backgroundColor: '#2a2a2a' }} aria-label="Loading" />
    case 'nodata':
      return <span className="text-sm" style={{ color: '#6b6b6b' }}>No data</span>
    case 'notSaved':
      return <span className="text-xs" style={{ color: '#6b6b6b' }} title="This metric was added after the address was saved. Refresh to load it.">Not in saved report</span>
    case 'unavailable':
      return <span className="text-xs" style={{ color: '#a0a0a0' }} title="The source didn't answer when this report was made. Refresh to load it.">Temporarily unavailable</span>
    case 'retry':
      return <span className="text-xs font-semibold" style={{ color: '#f59e0b' }}>Try again shortly</span>
  }
  return (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5 flex-wrap">
        <span className="text-sm font-semibold" style={{ color: cell.color ?? '#ffffff' }}>{cell.text}</span>
        {best && (
          <span className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded" style={{ color: '#f97316', backgroundColor: '#f973161a' }}>
            Best
          </span>
        )}
      </span>
      {cell.sub && <span className="text-xs leading-snug" style={{ color: '#a0a0a0' }}>{cell.sub}</span>}
    </div>
  )
}

function AsOfLine({ date }: { date: string | null }) {
  if (date === null) return <p className="text-xs" style={{ color: '#a0a0a0' }}>Live data</p>
  const d = new Date(date)
  const stale = Date.now() - d.getTime() > STALE_DAYS * 86400000
  const text = `Data as of ${d.toLocaleDateString()}`
  return stale ? (
    <p
      className="text-xs font-semibold px-1.5 py-0.5 rounded w-fit"
      style={{ color: '#f97316', backgroundColor: '#f973161a', border: '1px solid #f9731633' }}
      title={`Fetched ${d.toLocaleString()}. Older than ${STALE_DAYS} days: refresh for current data.`}
    >
      {text}
    </p>
  ) : (
    <p className="text-xs" style={{ color: '#a0a0a0' }} title={`Fetched ${d.toLocaleString()}`}>{text}</p>
  )
}

function columnLabel(c: Column): string {
  if (c.country === 'US') return `${usStateByAbbr(c.saved.metrics.state)?.name ?? c.saved.metrics.state}, United States`
  // The commune from the report itself; the nearest ranked area can be far off (e.g. Zermatt → Thun)
  const census = c.metrics.censusData
  if (census?.available && census.commune) return `${census.commune}${census.canton ? ` (${census.canton})` : ''}, Switzerland`
  return `${nearestNeighborhood(c.saved.lat, c.saved.lng)}, Switzerland`
}

// ─── signed in ───────────────────────────────────────────────────────────────

function CompareTable({ userId }: { userId: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const flags = useFeatureFlags()
  const ids = useMemo(() => parseIds(params.get('ids')), [params])

  const [saved, setSaved] = useState<SavedAddress[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [live, setLive] = useState<Map<string, UsSource>>(new Map())
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [refreshNote, setRefreshNote] = useState<Record<string, string>>({})
  const opened = useRef<string | null>(null)
  const started = useRef(new Set<string>())

  // A compare a guest asked for before signing up: they're back on this page now
  useEffect(() => {
    const pending = getPendingAction()
    if (pending?.action === 'compare') {
      clearPendingAction()
      capture('signup_completed_from_prompt', { feature: 'compare' })
    }
  }, [userId])

  useEffect(() => {
    fetchSavedAddresses()
      .then(rows => setSaved(rows.filter(isComparable)))
      .catch(err => setLoadError(err instanceof Error ? err.message : 'Could not load your saved addresses'))
  }, [])

  const byId = useMemo(() => new Map((saved ?? []).map(s => [s.id, s])), [saved])
  const selected = useMemo(() => ids.map(id => byId.get(id)).filter((s): s is SavedAddress => !!s), [ids, byId])
  const columns = useMemo(() => selected.map(s => columnFor(s, live)), [selected, live])

  // Live fetches for US addresses saved without a report, two addresses at a time
  useEffect(() => {
    for (const s of selected) {
      if (!isUsArea(s) || s.metrics.report || started.current.has(s.id)) continue
      started.current.add(s.id)
      const { lat, lng } = s.metrics.location
      const put = (r: Omit<UsSource, 'live'>) =>
        setLive(prev => new Map(prev).set(s.id, { ...r, live: true }))
      fetchQueue(() => fetchUsReport(lat, lng, COMPARE_US_KEYS, { onPart: put }))
        // Next time this address is shown, try the limited parts again
        .then(r => { if (r.limited.length) started.current.delete(s.id) })
    }
  }, [selected])

  useEffect(() => {
    if (!saved || selected.length < 2) return
    const key = selected.map(s => s.id).join(',')
    if (opened.current === key) return
    opened.current = key
    capture('compare_opened', { count: selected.length })
  }, [saved, selected])

  function setIds(next: string[]) {
    router.replace(next.length ? `/compare?ids=${next.join(',')}` : '/compare', { scroll: false })
  }

  function toggle(id: string) {
    setIds(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id].slice(0, MAX_COMPARE))
  }

  const refresh = useCallback(async (c: Column) => {
    setRefreshingId(c.id)
    setRefreshNote(prev => ({ ...prev, [c.id]: '' }))
    try {
      if (c.country === 'US') {
        const { lat, lng } = c.saved.metrics.location
        const put = (r: Omit<UsSource, 'live'>) =>
          setLive(prev => new Map(prev).set(c.id, { ...r, live: true }))
        const r = await fetchQueue(() => fetchUsReport(lat, lng, ALL_US_REPORT_KEYS, { fresh: true, onPart: put }))
        if (r.limited.length || r.unavailable.length) {
          // Never store a partial report over a complete one
          setRefreshNote(prev => ({ ...prev, [c.id]: 'Some sources hit a limit. Not saved; try again shortly.' }))
          return
        }
        const report = { data: r.data as Required<typeof r.data>, fetchedAt: new Date().toISOString() }
        const metrics = await updateSavedUsReport(c.saved, report)
        setSaved(prev => prev?.map(s => (s.id === c.id ? { ...s, metrics } : s)) ?? prev)
        setLive(prev => { const m = new Map(prev); m.delete(c.id); return m })
        return
      }

      // Swiss: the same full report as an address search. A rate-limited card
      // would come back as "unavailable", so watch for 429s from the Swiss
      // routes while it runs and keep the stored report if any appear.
      let limited = false
      const original = window.fetch
      const watching: typeof fetch = async (input, init) => {
        const res = await original(input, init)
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        const path = new URL(url, window.location.href).pathname
        if (res.status === 429 && path.startsWith('/api/') && !path.startsWith('/api/us/')) limited = true
        return res
      }
      window.fetch = watching
      let metrics: AddressMetrics
      try {
        const s = c.saved
        metrics = await fetchQueue(() => fetchFullMetrics(s.address, { lat: s.lat, lng: s.lng, formattedAddress: s.metrics.location?.formattedAddress ?? s.address }, s.metrics.radius ?? 800, s.metrics.id, true, flags.radon))
      } finally {
        if (window.fetch === watching) window.fetch = original
      }
      if (limited) {
        setRefreshNote(prev => ({ ...prev, [c.id]: 'Rate limit reached. Not saved; try again shortly.' }))
        return
      }
      if (losesOsmData(c.metrics, metrics)) {
        setRefreshNote(prev => ({ ...prev, [c.id]: "OpenStreetMap didn't answer. Not saved; try again shortly." }))
        return
      }
      await updateSavedAddressMetrics(c.id, metrics)
      setSaved(prev => prev?.map(s => (s.id === c.id ? { ...s, metrics } : s)) ?? prev)
    } catch {
      setRefreshNote(prev => ({ ...prev, [c.id]: "Couldn't refresh. Try again shortly." }))
    } finally {
      setRefreshingId(null)
    }
  }, [flags.radon])

  if (loadError) {
    return <p className="text-sm text-[#ef4444]">{loadError}</p>
  }
  if (!saved) {
    return <p className="text-sm" style={{ color: '#a0a0a0' }}>Loading your saved addresses…</p>
  }


  return (
    <div className="flex flex-col gap-6">
      {/* Pick which saved addresses are columns */}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#a0a0a0' }}>
          Your saved addresses · {ids.length}/{MAX_COMPARE} selected
        </p>
        {saved.length < 2 ? (
          <p className="text-sm" style={{ color: '#a0a0a0' }}>
            Save at least two street addresses to compare them. <Link href="/dashboard?tab=search" className="font-semibold" style={{ color: '#f97316' }}>Search an address →</Link>
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {saved.map(s => {
              const on = ids.includes(s.id)
              const full = !on && ids.length >= MAX_COMPARE
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggle(s.id)}
                  disabled={full}
                  aria-pressed={on}
                  title={full ? `Compare up to ${MAX_COMPARE} addresses` : undefined}
                  className={`text-xs px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 ${SENSITIVE_TEXT}`}
                  style={on
                    ? { backgroundColor: '#f973161a', border: '1px solid #f9731666', color: '#ffffff' }
                    : { backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a', color: '#a0a0a0' }}
                >
                  {on && <Check size={12} style={{ color: '#f97316' }} />}
                  {isUsArea(s) ? s.metrics.label : s.address}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {ids.length > selected.length && (
        <p className="text-xs" style={{ color: '#a0a0a0' }}>
          {ids.length - selected.length === 1 ? 'One address in the link isn’t' : 'Some addresses in the link aren’t'} in your saved street addresses, so {ids.length - selected.length === 1 ? 'it isn’t' : 'they aren’t'} shown.
        </p>
      )}

      {columns.length < 2 ? (
        <p className="text-sm" style={{ color: '#a0a0a0' }}>Pick two to four addresses above to compare them.</p>
      ) : (
        <CompareGrid columns={columns} radonOn={flags.radon} refresh={refresh} refreshingId={refreshingId} refreshNote={refreshNote} />
      )}
    </div>
  )
}

export type { Column }

/** The table itself: a header per address, then a row per metric, by section */
export function CompareGrid({ columns, radonOn, refresh, refreshingId, refreshNote }: {
  columns: Column[]
  radonOn: boolean
  refresh: (c: Column) => void
  refreshingId: string | null
  refreshNote: Record<string, string>
}) {
  const countries = new Set(columns.map(c => c.country))
  const mixed = countries.size > 1
  const visible = ROWS.filter(r => {
    if (r.id === 'radon' && !radonOn) return false
    if (mixed) return !!r.ch && !!r.us
    return (countries.has('CH') && !!r.ch) || (countries.has('US') && !!r.us)
  })
  const hidden = mixed ? ROWS.filter(r => !visible.includes(r) && !(r.id === 'radon' && !radonOn)) : []
  const chRadii = new Set(columns.filter(c => c.country === 'CH').map(c => (c.country === 'CH' ? c.metrics.radius ?? 800 : 0)))
  const anyLoading = columns.some(c => c.country === 'US' && c.us.live && COMPARE_US_KEYS.some(k => c.us.data[k] === undefined && !c.us.limited.includes(k) && !c.us.unavailable.includes(k)))

  const groups: Array<{ id: SectionId | 'overall'; rows: RowDef[] }> = []
  for (const r of visible) {
    const g = groups.find(x => x.id === r.section)
    if (g) g.rows.push(r)
    else groups.push({ id: r.section, rows: [r] })
  }

  return (
    <>
          {mixed && (
            <div className="rounded-xl px-4 py-3 text-xs flex gap-2" style={{ backgroundColor: '#f973160f', border: '1px solid #f9731633', color: '#e0e0e0' }}>
              <Info size={14} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
              <span>
                Swiss and US reports measure different things, so only the {visible.length} metrics both countries have are shown.
                Not shown: {hidden.map(r => r.label).join(', ')}. The two countries&apos; values come from different national sources,
                so no column is marked best.
              </span>
            </div>
          )}

          {/* Mobile: the metric column stays put and the addresses scroll sideways */}
          <div className="overflow-x-auto rounded-2xl" style={{ border: '1px solid #2a2a2a' }}>
            <table className="border-separate border-spacing-0 w-full text-left" style={{ minWidth: `${140 + columns.length * 180}px` }}>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 z-20 p-3 align-bottom w-[140px] sm:w-[200px]" style={{ backgroundColor: '#1a1a1a', borderBottom: '1px solid #2a2a2a', borderRight: '1px solid #2a2a2a' }}>
                    <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#6b6b6b' }}>Metric</span>
                  </th>
                  {columns.map(c => (
                    <th key={c.id} scope="col" className="p-3 align-top min-w-[180px]" style={{ backgroundColor: '#1a1a1a', borderBottom: '1px solid #2a2a2a' }}>
                      <div className="flex flex-col gap-1.5">
                        <div className={SENSITIVE_TEXT}>
                          <p className="text-white text-sm font-semibold leading-tight">
                            {c.country === 'US' ? c.saved.metrics.label : c.saved.metrics.location?.formattedAddress ?? c.saved.address}
                          </p>
                          <p className="text-xs mt-0.5" style={{ color: '#a0a0a0' }}>{columnLabel(c)}</p>
                        </div>
                        <AsOfLine date={asOf(c)} />
                        <button
                          type="button"
                          onClick={() => refresh(c)}
                          disabled={refreshingId !== null}
                          title={refreshingId !== null && refreshingId !== c.id ? 'One address at a time' : 'Re-run this report live and save it'}
                          className="text-xs font-semibold px-2.5 py-1 rounded-lg w-fit inline-flex items-center gap-1.5 text-white transition-all disabled:opacity-50"
                          style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
                        >
                          <RefreshCw size={12} className={refreshingId === c.id ? 'animate-spin' : undefined} />
                          {refreshingId === c.id ? 'Refreshing…' : 'Refresh'}
                        </button>
                        {refreshNote[c.id] && <p className="text-xs" style={{ color: '#f59e0b' }}>{refreshNote[c.id]}</p>}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map(g => (
                  <SectionRows
                    key={g.id}
                    title={g.id === 'overall' ? null : SECTION_LABEL[g.id]}
                    rows={g.rows}
                    columns={columns}
                    // Only within one country, once everything has arrived
                    highlight={!mixed && !anyLoading}
                    sameRadius={chRadii.size <= 1}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs" style={{ color: '#6b6b6b' }}>
            “Best” marks the strongest value where better is clear-cut (a lower hazard, a higher score); counts that depend on each address&apos;s amenity radius are only marked when the radius is the same.
            Saved reports show the data from when they were saved or last refreshed.
          </p>
    </>
  )
}

function SectionRows({ title, rows, columns, highlight, sameRadius }: {
  title: string | null
  rows: RowDef[]
  columns: Column[]
  highlight: boolean
  sameRadius: boolean
}) {
  const stickyCell = { backgroundColor: '#141414', borderRight: '1px solid #2a2a2a', borderBottom: '1px solid #222' }
  return (
    <>
      {title && (
        <tr>
          <th scope="rowgroup" className="sticky left-0 z-10 px-3 pt-5 pb-2" style={{ backgroundColor: '#0f0f0f', borderRight: '1px solid #2a2a2a' }}>
            <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#f97316' }}>{title}</span>
          </th>
          {columns.map(c => <td key={c.id} style={{ backgroundColor: '#0f0f0f' }} />)}
        </tr>
      )}
      {rows.map(r => {
        const cells = columns.map(c => cellFor(r, c))
        // A score that had to leave the amenities out can't be ranked against one that didn't
        const comparable = r.id !== 'overall' || !columns.some(c => c.country === 'CH' && c.metrics.amenityStatus === 'error')
        const best = highlight && comparable && (!r.radiusDependent || sameRadius) ? bestOf(cells.map(c => c ?? { kind: 'nodata' as const })) : new Set<number>()
        return (
          <tr key={r.id}>
            <th scope="row" className="sticky left-0 z-10 p-3 align-top text-xs sm:text-sm font-medium text-white" style={stickyCell}>
              {r.label}
            </th>
            {cells.map((cell, i) => (
              <td
                key={columns[i].id}
                className="p-3 align-top"
                style={{
                  borderBottom: '1px solid #222',
                  backgroundColor: best.has(i) ? '#f973160d' : '#1a1a1a',
                  boxShadow: best.has(i) ? 'inset 0 0 0 1px #f9731655' : undefined,
                }}
              >
                <CellView cell={cell} best={best.has(i)} />
              </td>
            ))}
          </tr>
        )
      })}
    </>
  )
}

// ─── guests ──────────────────────────────────────────────────────────────────

function GuestCompare() {
  const promptSignup = useSignupPrompt()
  const params = useSearchParams()
  const ids = useMemo(() => parseIds(params.get('ids')), [params])
  const next = ids.length ? `/compare?ids=${ids.join(',')}` : '/compare'
  const open = useCallback(
    () => promptSignup('compare', { next, pending: { action: 'compare', ids } }),
    [promptSignup, next, ids]
  )
  // Arriving here signed out is itself a click on Compare
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current) return
    shown.current = true
    open()
  }, [open])

  return (
    <div className="flex flex-col gap-5 max-w-xl">
      <div>
        <h2 className="text-white font-bold">Compare addresses side by side</h2>
        <p className="text-sm mt-1 leading-relaxed" style={{ color: '#a0a0a0' }}>
          Save the addresses you&apos;re considering, then put two to four of them next to each other: safety, hazards,
          environment and daily life, metric by metric. Free with an account.
        </p>
      </div>
      <button
        type="button"
        onClick={open}
        className="px-4 py-2.5 rounded-xl text-sm font-bold text-white w-fit inline-flex items-center gap-2"
        style={{ backgroundColor: '#f97316' }}
      >
        Compare
      </button>
      <SignupButtons feature="compare" next={next} pending={{ action: 'compare', ids }} />
    </div>
  )
}

// ─── page ────────────────────────────────────────────────────────────────────

export default function ComparePage() {
  const [userId, setUserId] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null))
  }, [])

  const guest = userId === null
  return (
    <SignupPromptProvider guest={guest}>
      <div className="min-h-screen" style={{ backgroundColor: '#0f0f0f' }}>
        <AppHeader currentPage="compare" guest={guest} next="/compare" />
        <div className={`${APP_WIDTH} mx-auto px-4 sm:px-6 pt-8 pb-24 sm:pb-8 flex flex-col gap-6`}>
          <div>
            <Link href="/dashboard?tab=saved" className="text-xs mb-2 flex items-center gap-1 w-fit" style={{ color: '#a0a0a0' }}>
              <ArrowLeft size={14} /> Back to saved addresses
            </Link>
            <h1 className="text-2xl sm:text-3xl font-black text-white">Compare</h1>
          </div>
          {userId === undefined ? (
            <p className="text-sm" style={{ color: '#a0a0a0' }}>Loading…</p>
          ) : userId === null ? (
            <GuestCompare />
          ) : (
            <CompareTable userId={userId} />
          )}
        </div>
      </div>
    </SignupPromptProvider>
  )
}
