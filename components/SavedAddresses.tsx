"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ViewSwap } from './motion'
import { ArrowLeft, MapPin, Building2, Columns3 } from 'lucide-react'
import {
  fetchSavedAddresses,
  updateSavedAddressMetrics,
  deleteSavedAddress,
  isSwissSaved,
  isUsArea,
  type SwissSavedAddress,
  type UsSavedArea,
} from '@/lib/savedAddresses'
import { usStateByAbbr } from '@/lib/usStates'
import UsResults from './UsResults'
import { fetchFullMetrics, lostSources, missingMetrics } from '@/lib/metrics'
import { AddressMetrics, SavedAddress } from '@/lib/types'
import { ALL_AREAS, nearestNeighborhood } from '@/lib/neighborhoods'
import AddressResults from './AddressResults'
import ResultsHeader, { CommuneLine } from './ResultsHeader'
import { PermitsNearby, WatchToggle } from './PermitWatch'
import { useFeatureFlags } from './FeatureFlags'
import { SENSITIVE_TEXT } from '@/lib/analytics'
import { ACCENT, ON_ACCENT, POOR_TEXT } from '@/lib/colors'

const NEIGHBORHOOD_NAMES = new Set(ALL_AREAS.map(n => n.name))

interface SavedAddressesProps {
  onViewNeighborhood?: (name: string) => void
}

const MAX_COMPARE = 4
/** Saved addresses that aren't near any area we rank */
const OTHER_PLACES = 'Other places'

/** Ticks a saved place for Compare. Areas get a disabled box that says why. */
function CompareCheckbox({ checked, disabled, title, onChange }: { checked: boolean; disabled?: boolean; title?: string; onChange: () => void }) {
  return (
    <label
      onClick={e => e.stopPropagation()}
      title={title}
      className={`shrink-0 inline-flex items-center gap-1.5 text-xs select-none ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
      style={{ color: checked ? ACCENT : '#a0a0a0' }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="w-4 h-4 rounded accent-accent disabled:cursor-not-allowed"
        aria-label={title ?? 'Select for comparison'}
      />
      Compare
    </label>
  )
}

function isMetricsIncomplete(metrics: AddressMetrics): boolean {
  return (
    metrics.groceryCount === undefined ||
    metrics.transitCount === undefined ||
    metrics.parkCount === undefined ||
    metrics.schoolCount === undefined ||
    metrics.healthcareCount === undefined ||
    metrics.diningCount === undefined ||
    metrics.libraryCount === undefined ||
    metrics.bankCount === undefined ||
    metrics.worshipCount === undefined ||
    metrics.parkingCount === undefined ||
    metrics.places === undefined ||
    metrics.places?.school === undefined ||
    metrics.places?.healthcare === undefined ||
    metrics.places?.dining === undefined ||
    metrics.places?.library === undefined ||
    metrics.places?.bank === undefined ||
    metrics.places?.worship === undefined ||
    metrics.places?.parking === undefined
  )
}

export default function SavedAddresses({ onViewNeighborhood }: SavedAddressesProps) {
  const router = useRouter()
  const [compareIds, setCompareIds] = useState<string[]>([])
  const [addresses, setAddresses] = useState<SavedAddress[]>([])
  const [neighborhoodMap, setNeighborhoodMap] = useState<Map<string, string>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshingId, setRefreshingId] = useState<string | null>(null)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const flags = useFeatureFlags()

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const data = await fetchSavedAddresses()
      setAddresses(data)
      // Compute neighborhood assignments synchronously (pure CPU, no async needed)
      const map = new Map<string, string>()
      for (const a of data) {
        // Only Swiss street addresses sit in a Swiss area
        if (isSwissSaved(a) && !NEIGHBORHOOD_NAMES.has(a.address)) {
          const area = nearestNeighborhood(a.lat, a.lng)
          if (area) map.set(a.id, area)
        }
      }
      setNeighborhoodMap(map)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load saved addresses')
    } finally {
      setLoading(false)
    }
  }

  async function handleRefresh(saved: SwissSavedAddress) {
    setRefreshingId(saved.id)
    setError(null)
    try {
      const radius = saved.metrics.radius ?? 800
      const location = { lat: saved.lat, lng: saved.lng, formattedAddress: saved.address }
      // Saved areas share this list; only entries saved from an address search
      // carry risks, and a refresh keeps it that way
      const metrics = await fetchFullMetrics(saved.address, location, radius, saved.metrics.id, saved.metrics.risks !== undefined, flags.radon)
      const lost = lostSources(saved.metrics, metrics)
      if (lost.length) {
        setError(`Temporarily unavailable: ${lost.join(', ')}. The saved report was kept. Try again shortly.`)
        return
      }
      await updateSavedAddressMetrics(saved.id, metrics)
      setAddresses(prev => prev.map(a => (a.id === saved.id ? { ...a, metrics } : a)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refresh data')
    } finally {
      setRefreshingId(null)
    }
  }

  // A card's "Try again" got its source: update the open address and store it.
  // The ref holds the newest list, so two retries finishing together both count.
  const latest = useRef(addresses)
  const saving = useRef<Promise<void>>(Promise.resolve())
  useEffect(() => { latest.current = addresses }, [addresses])
  const updateSelected = useCallback((update: (current: AddressMetrics) => AddressMetrics) => {
    const saved = latest.current.find(a => a.id === selectedId)
    if (!saved || !isSwissSaved(saved)) return
    const metrics = update(saved.metrics)
    if (metrics === saved.metrics) return
    latest.current = latest.current.map(a => (a.id === saved.id ? { ...a, metrics } : a))
    setAddresses(latest.current)
    // One after another, so the newest version is the one that stays
    saving.current = saving.current
      .then(() => updateSavedAddressMetrics(saved.id, metrics))
      .catch(() => setError("The report is updated here, but couldn't be saved."))
  }, [selectedId])

  function setWatchLocal(id: string, enabled: boolean) {
    setAddresses(prev => prev.map(a => (a.id === id ? { ...a, watch_enabled: enabled } : a)))
  }

  async function handleRemove(id: string) {
    setRemovingId(id)
    setError(null)
    try {
      await deleteSavedAddress(id)
      setAddresses(prev => prev.filter(a => a.id !== id))
      setCompareIds(prev => prev.filter(x => x !== id))
      setNeighborhoodMap(prev => { const m = new Map(prev); m.delete(id); return m })
      setSelectedId(prev => (prev === id ? null : prev))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove address')
    } finally {
      setRemovingId(null)
    }
  }

  if (loading) {
    return <p style={{ color: '#a0a0a0' }} className="text-sm">Loading saved addresses...</p>
  }

  const selected = addresses.find(a => a.id === selectedId) ?? null

  const toggleCompare = (id: string) =>
    setCompareIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : prev.length >= MAX_COMPARE ? prev : [...prev, id]))

  const compareBox = (id: string, isArea: boolean) => isArea
    ? <CompareCheckbox checked={false} disabled title="Compare works for street addresses" onChange={() => {}} />
    : <CompareCheckbox
        checked={compareIds.includes(id)}
        disabled={!compareIds.includes(id) && compareIds.length >= MAX_COMPARE}
        title={!compareIds.includes(id) && compareIds.length >= MAX_COMPARE ? `Compare up to ${MAX_COMPARE} addresses` : undefined}
        onChange={() => toggleCompare(id)}
      />

  const removeButton = (id: string, size: 'sm' | 'md') => (
    <button
      onClick={e => { e.stopPropagation(); handleRemove(id) }}
      disabled={removingId === id}
      className={`${size === 'md' ? 'px-4 py-2 text-sm' : 'px-3 py-1.5 text-xs ml-auto'} rounded-lg font-semibold transition-all disabled:opacity-50`}
      style={{ backgroundColor: '#2a2a2a', color: POOR_TEXT, border: '1px solid #3a3a3a' }}
    >
      {removingId === id ? 'Removing...' : 'Remove'}
    </button>
  )

  // List ↔ one address's detail, swapped with the shared ViewSwap
  let view: React.ReactNode
  if (selected && isUsArea(selected)) {
    // US areas reopen with live US data; nothing to refresh, no Swiss compare or watch
    view = (
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-xl px-4 py-3 text-sm text-poor" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
            {error}
          </div>
        )}
        <ResultsHeader
          above={
            <button
              onClick={() => setSelectedId(null)}
              className="text-xs mb-2 transition-colors flex items-center gap-1"
              style={{ color: '#a0a0a0' }}
            >
              <ArrowLeft size={14} /> Back to saved addresses
            </button>
          }
          title={selected.metrics.label}
          below={
            <p style={{ color: '#a0a0a0' }} className="text-xs mt-1">
              Saved on {new Date(selected.created_at).toLocaleDateString()} · always shows the latest data
            </p>
          }
          actions={removeButton(selected.id, 'md')}
        />
        <UsResults location={selected.metrics.location} />
      </div>
    )
  } else if (selected && isSwissSaved(selected)) {
    const hood = !NEIGHBORHOOD_NAMES.has(selected.address) ? neighborhoodMap.get(selected.id) : null

    view = (
      <div className="flex flex-col gap-4">
        {error && (
          <div className="rounded-xl px-4 py-3 text-sm text-poor" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
            {error}
          </div>
        )}

        <ResultsHeader
          above={
            <button
              onClick={() => setSelectedId(null)}
              className="text-xs mb-2 transition-colors flex items-center gap-1"
              style={{ color: '#a0a0a0' }}
            >
              <ArrowLeft size={14} /> Back to saved addresses
            </button>
          }
          title={selected.metrics.location?.formattedAddress ?? selected.address}
          below={<>
            <CommuneLine data={selected.metrics.censusData} />
            <p style={{ color: '#a0a0a0' }} className="text-xs mt-1">
              Saved on {new Date(selected.created_at).toLocaleDateString()}
            </p>
            {hood && (
              <div className={`flex flex-wrap items-center gap-1.5 mt-1.5 ${SENSITIVE_TEXT}`}>
                <MapPin size={12} style={{ color: '#a0a0a0' }} />
                <span className="text-xs" style={{ color: '#a0a0a0' }}>Nearest area</span>
                {onViewNeighborhood ? (
                  <button
                    onClick={() => onViewNeighborhood(hood)}
                    className="text-xs font-semibold transition-colors"
                    style={{ color: ACCENT }}
                    onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
                    onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}
                  >
                    {hood} →
                  </button>
                ) : (
                  <span className="text-xs font-semibold" style={{ color: '#a0a0a0' }}>{hood}</span>
                )}
              </div>
            )}
            {isMetricsIncomplete(selected.metrics) && (
              <p
                className="text-xs font-semibold px-2 py-1 rounded-lg w-fit mt-2"
                style={{ color: ACCENT, backgroundColor: '#f973161a', border: '1px solid #f9731633' }}
              >
                Data outdated — click &quot;Refresh data&quot; to load new metrics
              </p>
            )}
          </>}
          actions={<>
            <div className="text-right">
              <p style={{ color: '#a0a0a0' }} className="text-xs">Overall</p>
              <p className="text-2xl font-bold" style={{ color: ACCENT }}>{selected.metrics.overallScore ?? '—'}</p>
            </div>
            <button
              onClick={() => handleRefresh(selected)}
              disabled={refreshingId === selected.id}
              className="px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50"
              style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
            >
              {refreshingId === selected.id ? 'Refreshing...' : 'Refresh data'}
            </button>
            {removeButton(selected.id, 'md')}
          </>}
        />

        {/* Construction watch: street addresses only — 300 m around an area's centre means nothing */}
        {!NEIGHBORHOOD_NAMES.has(selected.address) && (
          <>
            <WatchToggle saved={selected} onChange={enabled => setWatchLocal(selected.id, enabled)} />
            <PermitsNearby saved={selected} />
          </>
        )}

        <AddressResults metrics={selected.metrics} onUpdate={updateSelected} />
      </div>
    )
  } else {
    view = (
    <div className="flex flex-col gap-4">
      {error && (
        <div className="rounded-xl px-4 py-3 text-sm text-poor" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
          {error}
        </div>
      )}

      {addresses.length === 0 && (
        <p style={{ color: '#a0a0a0' }} className="text-sm">
          You haven&apos;t saved any addresses yet. Search for an address and click &quot;Save this address&quot; to add it here.
        </p>
      )}

      {addresses.length > 0 && (() => {
        const swiss = addresses.filter(isSwissSaved)
        const streetAddresses = swiss.filter(a => !NEIGHBORHOOD_NAMES.has(a.address))
        const savedNeighborhoods = swiss.filter(a => NEIGHBORHOOD_NAMES.has(a.address))
        const usAreas = addresses.filter(isUsArea).filter(a => a.metrics.place !== 'address')
        const usAddresses = addresses.filter(isUsArea).filter(a => a.metrics.place === 'address')

        const renderUsCard = (saved: UsSavedArea) => (
          <div
            key={saved.id}
            onClick={() => setSelectedId(saved.id)}
            className="rounded-xl p-4 flex flex-col gap-3 cursor-pointer transition-colors hover:border-accent"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2 min-w-0">
                {saved.metrics.place === 'address'
                  ? <MapPin size={14} className="shrink-0 mt-0.5" style={{ color: '#a0a0a0' }} />
                  : <Building2 size={14} className="shrink-0 mt-0.5" style={{ color: ACCENT }} />}
                <div className={`min-w-0 ${SENSITIVE_TEXT}`}>
                  <p className="text-white font-semibold text-sm leading-tight">{saved.metrics.label}</p>
                  <p className="text-xs mt-0.5" style={{ color: '#a0a0a0' }}>
                    {usStateByAbbr(saved.metrics.state)?.name ?? saved.metrics.state}, United States
                  </p>
                </div>
              </div>
              {compareBox(saved.id, saved.metrics.place !== 'address')}
            </div>
            <p style={{ color: '#a0a0a0' }} className="text-xs">
              Saved {new Date(saved.created_at).toLocaleDateString()} · opens with the latest US data
            </p>
            <div className="flex items-center gap-2 mt-1">
              {removeButton(saved.id, 'sm')}
            </div>
          </div>
        )

        const renderCard = (saved: SwissSavedAddress, isNeighborhood: boolean) => {
          const hood = !isNeighborhood ? neighborhoodMap.get(saved.id) : null
          const unavailable = missingMetrics(saved.metrics).filter(x => x.reason === 'temporarily unavailable').map(x => x.label)
          return (
            <div
              key={saved.id}
              onClick={() => setSelectedId(saved.id)}
              className="rounded-xl p-4 flex flex-col gap-3 cursor-pointer transition-colors hover:border-accent"
              style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2 min-w-0">
                  {isNeighborhood
                    ? <Building2 size={14} className="shrink-0 mt-0.5" style={{ color: ACCENT }} />
                    : <MapPin size={14} className="shrink-0 mt-0.5" style={{ color: '#a0a0a0' }} />
                  }
                  <div className={`min-w-0 ${SENSITIVE_TEXT}`}>
                    <p className="text-white font-semibold text-sm leading-tight">{saved.address}</p>
                    {hood && (
                      <button
                        onClick={e => { e.stopPropagation(); onViewNeighborhood?.(hood) }}
                        className="text-xs flex items-center gap-1 mt-0.5 transition-colors"
                        style={{ color: '#a0a0a0' }}
                        onMouseEnter={e => { if (onViewNeighborhood) e.currentTarget.style.color = ACCENT }}
                        onMouseLeave={e => { e.currentTarget.style.color = '#a0a0a0' }}
                      >
                        <MapPin size={10} style={{ color: 'inherit' }} />
                        {hood}
                        {onViewNeighborhood && <span style={{ color: ACCENT }}> →</span>}
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-3 shrink-0">
                  {compareBox(saved.id, isNeighborhood)}
                  <div className="text-right">
                    <p style={{ color: '#a0a0a0' }} className="text-xs">Overall</p>
                    <p className="text-xl font-bold" style={{ color: ACCENT }}>{saved.metrics.overallScore ?? '—'}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs" style={{ color: '#a0a0a0' }}>
                <div>
                  <p className="font-semibold text-white">{saved.metrics.aqi ?? '—'}</p>
                  <p>AQI</p>
                </div>
                <div>
                  <p className="font-semibold text-white">{saved.metrics.walkabilityScore ?? '—'}</p>
                  <p>Walkability</p>
                </div>
                <div>
                  <p className="font-semibold text-white">{saved.metrics.safetyScore ?? '—'}</p>
                  <p>Safety</p>
                </div>
              </div>

              <p style={{ color: '#a0a0a0' }} className="text-xs">
                Saved {new Date(saved.created_at).toLocaleDateString()}
              </p>

              {unavailable.length > 0 && (
                <p style={{ color: '#a0a0a0' }} className="text-xs">
                  Temporarily unavailable, and left out of the score: {unavailable.join(', ')}. Refresh to load {unavailable.length === 1 ? 'it' : 'them'}.
                </p>
              )}

              {isMetricsIncomplete(saved.metrics) && (
                <p
                  className="text-xs font-semibold px-2 py-1 rounded-lg w-fit"
                  style={{ color: ACCENT, backgroundColor: '#f973161a', border: '1px solid #f9731633' }}
                >
                  Data outdated — refresh to load new metrics
                </p>
              )}

              {!isNeighborhood && <WatchToggle saved={saved} onChange={enabled => setWatchLocal(saved.id, enabled)} />}

              <div className="flex items-center gap-2 mt-1">
                <button
                  onClick={e => { e.stopPropagation(); handleRefresh(saved) }}
                  disabled={refreshingId === saved.id}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-all disabled:opacity-50"
                  style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
                >
                  {refreshingId === saved.id ? 'Refreshing...' : 'Refresh data'}
                </button>
                {removeButton(saved.id, 'sm')}
              </div>
            </div>
          )
        }

        // Group street addresses by neighborhood when there are 3 or more
        const renderStreetAddresses = () => {
          if (streetAddresses.length >= 3 && neighborhoodMap.size > 0) {
            const byNeighborhood = new Map<string, SwissSavedAddress[]>()
            for (const a of streetAddresses) {
              const n = neighborhoodMap.get(a.id) ?? OTHER_PLACES
              if (!byNeighborhood.has(n)) byNeighborhood.set(n, [])
              byNeighborhood.get(n)!.push(a)
            }
            const groups = [...byNeighborhood.entries()].sort((a, b) => b[1].length - a[1].length)
            return (
              <div className="flex flex-col gap-5">
                {groups.map(([hood, addrs]) => (
                  <div key={hood} className="flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                      <MapPin size={12} style={{ color: '#a0a0a0' }} />
                      <span className="text-xs font-semibold" style={{ color: '#a0a0a0' }}>
                        {hood} ({addrs.length})
                      </span>
                      {onViewNeighborhood && hood !== OTHER_PLACES && (
                        <button
                          onClick={() => onViewNeighborhood(hood)}
                          className="text-xs transition-colors ml-1"
                          style={{ color: ACCENT }}
                          onMouseEnter={e => (e.currentTarget.style.textDecoration = 'underline')}
                          onMouseLeave={e => (e.currentTarget.style.textDecoration = 'none')}
                        >
                          View area →
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {addrs.map(saved => renderCard(saved, false))}
                    </div>
                  </div>
                ))}
              </div>
            )
          }
          return (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {streetAddresses.map(saved => renderCard(saved, false))}
            </div>
          )
        }

        const n = compareIds.length
        const canCompare = n >= 2 && n <= MAX_COMPARE
        return (
          <>
            {streetAddresses.length + usAddresses.length >= 2 && (
              <div
                className="sticky top-[60px] z-[5] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                style={{ backgroundColor: '#141414', border: '1px solid #2a2a2a' }}
              >
                <p className="text-xs" style={{ color: '#a0a0a0' }}>
                  {n === 0 ? `Tick 2–${MAX_COMPARE} addresses to compare them side by side.` : n === 1 ? 'Tick at least one more address.' : `${n} addresses selected.`}
                </p>
                <div className="flex items-center gap-2">
                  {n > 0 && (
                    <button onClick={() => setCompareIds([])} className="text-xs px-3 py-1.5 rounded-lg" style={{ color: '#a0a0a0', backgroundColor: '#2a2a2a' }}>
                      Clear
                    </button>
                  )}
                  <button
                    onClick={() => router.push(`/compare?ids=${compareIds.join(',')}`)}
                    disabled={!canCompare}
                    className="px-4 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                    style={{ color: canCompare ? ON_ACCENT : 'white', backgroundColor: canCompare ? ACCENT : '#2a2a2a', border: `1px solid ${canCompare ? ACCENT : '#3a3a3a'}` }}
                  >
                    <Columns3 size={14} /> Compare ({n})
                  </button>
                </div>
              </div>
            )}

            {streetAddresses.length + usAddresses.length > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <MapPin size={13} style={{ color: '#a0a0a0' }} />
                  <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#a0a0a0' }}>
                    Saved Addresses
                  </span>
                </div>
                {streetAddresses.length > 0 && renderStreetAddresses()}
                {usAddresses.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{usAddresses.map(renderUsCard)}</div>
                )}
              </div>
            )}

            {savedNeighborhoods.length + usAreas.length > 0 && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <Building2 size={13} style={{ color: ACCENT }} />
                  <span className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#a0a0a0' }}>
                    Saved Areas
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {savedNeighborhoods.map(saved => renderCard(saved, true))}
                  {usAreas.map(renderUsCard)}
                </div>
              </div>
            )}
          </>
        )
      })()}
    </div>
    )
  }

  return <ViewSwap viewKey={selected ? `detail:${selected.id}` : 'list'} depth={selected ? 1 : 0}>{view}</ViewSwap>
}
