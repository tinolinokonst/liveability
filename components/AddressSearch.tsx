"use client"

import { useState, useEffect, useId, useRef, useCallback } from 'react'
import { ArrowLeft, HardHat, Plus, Search, X } from 'lucide-react'
import { geocodeAddress } from '@/lib/geocoding'
import { isValidAddress } from '@/lib/addressInput'
import { takeReportPreload } from '@/lib/reportPreload'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import { useFeatureFlags } from './FeatureFlags'
import { buildMetrics } from '@/lib/metrics'
import { fetchAddressReport } from '@/lib/addressReport'
import { AQIResult } from '@/lib/airquality'
import { countryOf } from '@/lib/country'
import { providersFor } from '@/lib/providers'
import { usePlaceSuggestions, type PlaceSuggestion } from '@/lib/usePlaceSuggestions'
import SuggestionList from './SuggestionList'
import { findSavedNear, saveAddress, saveUsArea, setWatch } from '@/lib/savedAddresses'
import { clearPendingAction, dashboardPath, getPendingAction, GuestLimitError, GUEST_LIMIT_MESSAGE } from '@/lib/guest'
import { SignupButtons, useSignupPrompt } from './SignupPrompt'
import { notify } from './Toast'
import { getPriorities } from '@/lib/priorities'
import { AddressMetrics, AmenityScores, CrimeResult, GeoLocation } from '@/lib/types'
import AddressResults from './AddressResults'
import CoverageComingSoon from './CoverageComingSoon'
import MoreMenu, { type MoreAction } from './MoreMenu'
import ResultsHeader, { CommuneLine } from './ResultsHeader'
import SaveHeart, { useSavedState } from './SaveHeart'
import ShareButton from './ShareButton'

interface AddressSearchProps {
  onAdd?: (metrics: AddressMetrics) => void
  compareCount?: number
  userId?: string | null
  initialAddress?: string | null
  /** With initialAddress: the amenity radius to search with (resuming after sign-up) */
  initialRadius?: number | null
  onBack?: () => void
  /** True from the moment a search starts until it fails: the page around it makes room for the report */
  onCompactChange?: (compact: boolean) => void
}

const RADIUS_OPTIONS: Array<{ label: string; meters: number }> = [
  { label: '400m', meters: 400 },
  { label: '800m', meters: 800 },
  { label: '1.6km', meters: 1600 },
  { label: '3km', meters: 3000 },
]

export default function AddressSearch({ onAdd, compareCount = 0, userId, initialAddress, initialRadius, onBack, onCompactChange }: AddressSearchProps) {
  const promptSignup = useSignupPrompt()
  // The address as searched (the query, not Google's formatting): what a
  // pending save is matched against after sign-up
  const [searchedAddress, setSearchedAddress] = useState<string | null>(null)
  const [guestLimited, setGuestLimited] = useState(false)
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [radiusLoading, setRadiusLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [validationError, setValidationError] = useState(false)
  const [result, setResult] = useState<AddressMetrics | null>(null)
  const [amenityData, setAmenityData] = useState<AmenityScores | null>(null)
  const [aqiData, setAqiData] = useState<AQIResult | null>(null)
  const [crimeData, setCrimeData] = useState<CrimeResult | null>(null)
  // Resolved, but in a country whose metrics aren't all available yet (US, for now)
  const [unscored, setUnscored] = useState<GeoLocation | null>(null)
  const [radius, setRadius] = useState(800)
  const flags = useFeatureFlags()
  // The place on screen (scored or not), and whether it's saved (heart button)
  const shownLocation = result?.location ?? unscored
  const { savedId, setSavedId, busy: saving, setBusy: setSaving, remove: unsave } = useSavedState(userId, shownLocation ?? null)

  // With a report on screen (or on its way) the search field is folded into a
  // bar with the address; "New search" brings it back
  const compact = loading || shownLocation !== null
  const [editing, setEditing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { onCompactChange?.(compact) }, [compact, onCompactChange])
  // Leaving the tab takes the report with it
  useEffect(() => () => onCompactChange?.(false), [onCompactChange])
  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  const autocompleteSelectedRef = useRef(false)
  const placeholder = flags.us ? 'e.g. Bahnhofstrasse 1, Zürich or 350 5th Ave, New York' : 'e.g. Bahnhofstrasse 1, Zürich'

  // Address suggestions (Google Places, New). `typed` is what the person
  // typed, as opposed to `query`, which a pick or a resumed search also sets:
  // only typing asks Google for suggestions.
  const listId = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { suggestions, resolve } = usePlaceSuggestions(typed, {
    // US only while US_ENABLED is on
    regionCodes: flags.us ? ['ch', 'us'] : ['ch'],
    minLength: 3,
  })
  const showList = open && suggestions.length > 0
  useEffect(() => { setActive(-1) }, [suggestions])

  async function pickSuggestion(s: PlaceSuggestion) {
    setOpen(false)
    setTyped('')
    setQuery(s.text)
    setValidationError(false)
    // A picked suggestion is a real place: skip the street-and-number check
    autocompleteSelectedRef.current = true
    const address = await resolve(s)
    setQuery(address)
    runSearch(address, true)
  }

  // Auto-search when navigated from AI Match with a pre-filled address
  useEffect(() => {
    if (!initialAddress) return
    setQuery(initialAddress)
    const r = initialRadius ?? radius
    if (initialRadius) setRadius(initialRadius)
    runSearch(initialAddress, true, r)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialAddress])

  // The query itself is never sent to analytics
  function failValidation() {
    setValidationError(true)
    capture('search_validation_failed')
  }

  async function runSearch(address: string, bypass = false, searchRadius = radius) {
    const trimmed = address.trim()
    if (!trimmed) return
    if (!bypass && !isValidAddress(trimmed, flags.us)) {
      failValidation()
      return
    }

    setValidationError(false)
    setEditing(false)
    setLoading(true)
    setError(null)
    setGuestLimited(false)
    setSearchedAddress(trimmed)
    setResult(null)
    setUnscored(null)

    try {
      // Already on its way if they came through /start
      const preload = takeReportPreload(trimmed, searchRadius)
      const location = preload?.location ?? await geocodeAddress(trimmed)
      if (!location) {
        setError(flags.us
          ? 'Address not found. Try a more specific Swiss or US address.'
          : 'Address not found. Try a more specific Swiss address.')
        return
      }

      // Each metric comes from the address's country's provider (lib/providers.ts)
      const load = () => fetchAddressReport(trimmed, location, searchRadius, { radon: flags.radon })
      // A source that failed while they were on /start may well answer now
      const report = await (preload ? preload.report.catch(load) : load())
      if (!report) {
        // US: the results are on screen now and fill in card by card
        setUnscored(location)
        capture('address_search_completed', { guest: !userId })
        return
      }
      setAqiData(report.aqi)
      setAmenityData(report.amenity)
      setCrimeData(report.crime)
      setResult(report.metrics)
      capture('address_search_completed', { guest: !userId })
    } catch (err) {
      if (err instanceof GuestLimitError) setGuestLimited(true)
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // A card's "Try again" got its source: put it in the report on screen
  const updateResult = useCallback(
    (update: (current: AddressMetrics) => AddressMetrics) => setResult(prev => prev && update(prev)), [])

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    setOpen(false)
    setTyped('')
    const bypass = autocompleteSelectedRef.current
    if (!bypass && !isValidAddress(query, flags.us)) {
      failValidation()
      return
    }
    await runSearch(query, bypass)
  }

  // Re-query Overpass when the amenity radius changes
  useEffect(() => {
    if (!result || !aqiData || !crimeData) return
    const providers = providersFor(countryOf(result.location))
    if (!providers) return

    let cancelled = false
    setRadiusLoading(true)

    providers.amenities(result.location.lat, result.location.lng, radius)
      .then(amenity => {
        if (cancelled) return
        setAmenityData(amenity)
        setResult(prev => {
          if (!prev) return null
          const updated = buildMetrics(
            prev.address,
            prev.location,
            aqiData,
            amenity,
            crimeData,
            prev.sunlight ?? { score: null, hoursPerYear: null, available: false },
            prev.noise ?? { score: null, level: null, nearestRoad: null, available: false },
            prev.censusData ?? { medianHouseholdIncome: null, totalPopulation: null, available: false },
            prev.nearestEssentials ?? { trainStation: null, busStop: null, grocery: null, hospital: null, pharmacy: null, school: null, library: null, park: null, bank: null, dining: null, worship: null, parking: null, searchRadiusKm: 15 },
            prev.transitCh,
            prev.id,
            prev.risks
          )
          return { ...updated, cityAqi: prev.cityAqi, cityAqiName: prev.cityAqiName }
        })
      })
      .finally(() => {
        if (!cancelled) setRadiusLoading(false)
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [radius])

  function handleAdd() {
    if (result && onAdd) onAdd(result)
  }

  async function handleSave(opts: { watch?: boolean } = {}): Promise<boolean> {
    if (!userId || (!result && !unscored)) return false

    setSaving(true)
    try {
      const point = (result?.location ?? unscored)!
      // Already saved (say, before signing up on another device): don't save twice
      const existing = await findSavedNear(point.lat, point.lng).catch(() => null)
      if (existing) {
        if (opts.watch && result) await setWatch(existing, true)
        setSavedId(existing)
        return true
      }
      if (result) {
        const row = await saveAddress(userId, result)
        if (opts.watch) await setWatch(row.id, true)
        setSavedId(row.id)
      } else if (unscored) {
        // US addresses: stored like a US area, reopened with live US data
        const row = await saveUsArea(userId, { label: unscored.formattedAddress, state: unscored.us?.stateAbbr ?? '', location: unscored, place: 'address' })
        setSavedId(row.id)
      }
      capture('address_saved')
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save address')
      return false
    } finally {
      setSaving(false)
    }
  }

  // Guests: Save and Watch ask for an account, remembering what to do after
  const resumePath = () => dashboardPath({ tab: 'search', address: searchedAddress ?? undefined, radius, first: getPriorities() })
  function guestSave() {
    if (!searchedAddress) return
    promptSignup('save', { next: resumePath(), pending: { action: 'save', country: result ? 'CH' : 'US', address: searchedAddress } })
  }
  function guestWatch() {
    if (!searchedAddress) return
    promptSignup('watch', { next: resumePath(), pending: { action: 'watch', address: searchedAddress } })
  }

  // Back from sign-up with the same address loaded: finish what they asked for, once
  useEffect(() => {
    if (!userId || !searchedAddress || loading || (!result && !unscored)) return
    const pending = getPendingAction()
    if (!pending || (pending.action !== 'save' && pending.action !== 'watch')) return
    if (pending.address.trim().toLowerCase() !== searchedAddress.toLowerCase()) return
    if (pending.action === 'watch' && !result) return
    clearPendingAction()
    const watch = pending.action === 'watch'
    handleSave({ watch }).then(ok => {
      if (!ok) return
      capture('signup_completed_from_prompt', { feature: pending.action })
      notify(watch ? 'Address saved, construction watch on' : 'Address saved')
    })
    // handleSave reads the current result; these are the triggers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, searchedAddress, loading, result, unscored])

  async function toggleSave() {
    if (!userId) return guestSave()
    if (savedId) {
      await unsave().then(() => notify('Removed from saved addresses'), () => setError('Failed to remove the address'))
    } else if (await handleSave()) {
      notify('Address saved')
    }
  }

  const saveButton = <SaveHeart saved={!!savedId} busy={saving} onClick={toggleSave} />

  // Public read-only link to this report (/r/<id>); the server finds its address
  const shareButton = shownLocation && (
    <ShareButton
      key={`${shownLocation.lat},${shownLocation.lng}`}
      country={countryOf(shownLocation)}
      report={{ lat: shownLocation.lat, lng: shownLocation.lng }}
    />
  )

  // Buttons from sm up, behind "More" on phones
  const moreActions: MoreAction[] = result ? [
    // Signed in, the watch is switched on from Saved Addresses
    ...(!userId ? [{ label: 'Watch for construction', icon: HardHat, onClick: guestWatch }] : []),
    ...(onAdd && compareCount < 3 ? [{ label: 'Add to comparison', icon: Plus, onClick: handleAdd }] : []),
  ] : []

  const compareBadge = (
    <div
      className={`px-4 rounded-xl text-sm font-semibold flex items-center whitespace-nowrap ${compact ? 'py-2' : 'py-3'}`}
      style={{ backgroundColor: '#2a2a2a', color: '#f97316', border: '1px solid #3a3a3a' }}
    >
      Compare ({compareCount})
    </div>
  )

  // Shown in Daily life, where all but one of the cards it changes are
  const radiusControl = (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" role="group" aria-label="Amenity radius">
        <span style={{ color: '#a0a0a0' }} className="text-xs font-medium">Amenity radius</span>
        <div className="flex gap-2">
          {RADIUS_OPTIONS.map(opt => (
            <button
              key={opt.meters}
              type="button"
              onClick={() => {
                if (opt.meters === radius) return
                setRadius(opt.meters)
                capture('radius_changed', { radius: opt.meters })
              }}
              disabled={radiusLoading}
              aria-pressed={radius === opt.meters}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-50"
              style={{
                backgroundColor: radius === opt.meters ? '#f97316' : '#2a2a2a',
                color: radius === opt.meters ? '#0f0f0f' : '#a0a0a0',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {radiusLoading && <span style={{ color: '#a0a0a0' }} className="text-xs" role="status">Updating...</span>}
      </div>
      <p className="text-xs leading-relaxed" style={{ color: '#a0a0a0' }}>
        Also changes Green Space. Cards that say &ldquo;always&rdquo; keep their own radius.
      </p>
    </div>
  )

  return (
    <div className={`flex flex-col ${compact ? 'gap-4' : 'gap-6'}`}>
      {onBack && (
        <button
          onClick={onBack}
          className="text-xs flex items-center gap-1 self-start transition-colors"
          style={{ color: '#f97316' }}
        >
          <ArrowLeft size={14} /> Back to AI Match results
        </button>
      )}
      {compact && (
        <ResultsHeader
          eyebrow={null}
          title={shownLocation?.formattedAddress ?? searchedAddress}
          below={loading
            ? <p className="text-xs mt-1" style={{ color: '#a0a0a0' }} role="status">Loading the report…</p>
            : result ? <CommuneLine data={result.censusData} />
            : unscored?.us && <p className={`text-xs mt-1 ${SENSITIVE_TEXT}`} style={{ color: '#a0a0a0' }}>{unscored.us.countyName}, {unscored.us.stateName}</p>}
          aside={!loading && (
            <button
              type="button"
              onClick={() => {
                if (editing) { setQuery(searchedAddress ?? ''); setTyped(''); setValidationError(false) }
                setEditing(e => !e)
              }}
              aria-expanded={editing}
              className="whitespace-nowrap px-3 sm:px-4 py-2 rounded-lg text-sm font-semibold transition-all inline-flex items-center gap-1.5"
              style={{ color: '#f97316', backgroundColor: '#f973161a', border: '1px solid #f9731666' }}
            >
              {editing ? <><X size={14} /> Cancel</> : <><Search size={14} /> New search</>}
            </button>
          )}
          actions={!loading && <>
            {saveButton}
            {shareButton}
            {moreActions.map(a => (
              <button
                key={a.label}
                type="button"
                onClick={a.onClick}
                className="hidden sm:inline-flex px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all items-center gap-1.5"
                style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
              >
                <a.icon size={14} /> {a.label}
              </button>
            ))}
            <MoreMenu actions={moreActions} className="sm:hidden" />
            {compareCount > 0 && compareBadge}
          </>}
        />
      )}
      {/* Phones: full-width input, then the button row beneath it. Side by side
          at 375px left the input too narrow to show more than a few words. */}
      {(!compact || editing) && <form onSubmit={handleSearch} className="flex flex-wrap sm:flex-nowrap gap-3 items-start">
        <div className="basis-full sm:basis-auto sm:flex-1 min-w-0 flex flex-col gap-1">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
              aria-label="Address"
              value={query}
              onChange={e => {
                setQuery(e.target.value)
                setTyped(e.target.value)
                setOpen(true)
                setValidationError(false)
                autocompleteSelectedRef.current = false
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i + 1) % suggestions.length) }
                else if (e.key === 'ArrowUp' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i <= 0 ? suggestions.length - 1 : i - 1)) }
                else if (e.key === 'Escape') setOpen(false)
                // Enter on a highlighted suggestion picks it; with none
                // highlighted it submits the form with the typed text
                else if (e.key === 'Enter' && showList && suggestions[active]) { e.preventDefault(); pickSuggestion(suggestions[active]) }
              }}
              placeholder={placeholder}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              className="w-full rounded-xl px-4 py-3 text-sm text-white placeholder-[#a0a0a0] outline-none focus:ring-2 focus:ring-[#f97316] transition-all"
              style={{ backgroundColor: '#1a1a1a', border: `1px solid ${validationError ? '#ef4444' : '#2a2a2a'}` }}
            />
            <SuggestionList id={listId} show={showList} suggestions={suggestions} active={active} onPick={pickSuggestion} onHover={setActive} />
          </div>
          {validationError && (
            <p className="text-xs px-1" style={{ color: '#ef4444' }}>
              Please enter a full street address (e.g. Bahnhofstrasse 1, 8001 Zürich{flags.us ? ' or 350 5th Ave, New York, NY' : ''})
            </p>
          )}
        </div>
        <button
          type="submit"
          disabled={loading}
          onClick={(e) => {
            if (!autocompleteSelectedRef.current && !isValidAddress(query, flags.us)) {
              e.preventDefault()
              failValidation()
            }
          }}
          className="flex-1 sm:flex-none px-5 py-3 rounded-xl font-semibold text-sm text-white transition-all disabled:cursor-not-allowed"
          style={{
            backgroundColor: '#f97316',
            opacity: loading ? 0.5 : (!isValidAddress(query, flags.us) && !autocompleteSelectedRef.current ? 0.65 : 1),
          }}
        >
          {loading ? 'Searching...' : 'Search'}
        </button>
        {!compact && compareCount > 0 && compareBadge}
      </form>}

      {error && guestLimited ? (
        <div className="rounded-xl px-4 py-4 flex flex-col gap-3" style={{ backgroundColor: '#f973161a', border: '1px solid #f9731633' }}>
          <p className="text-sm font-semibold" style={{ color: '#f97316' }}>{GUEST_LIMIT_MESSAGE}</p>
          <div className="max-w-sm"><SignupButtons feature="rate_limit" next={resumePath()} /></div>
        </div>
      ) : error && (
        <div className="rounded-xl px-4 py-3 text-sm text-[#ef4444]" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
          {error}
        </div>
      )}

      {/* Resolved in a country that isn't fully scored yet (the US, for now) */}
      {unscored && !loading && (
        <CoverageComingSoon location={unscored} />
      )}

      {loading && (
        <div className="flex flex-col gap-4 animate-pulse">
          <div className="h-28 rounded-2xl" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }} />
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="rounded-xl p-4" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
                <div className="h-3 w-20 rounded mb-3" style={{ backgroundColor: '#2a2a2a' }} />
                <div className="h-7 w-12 rounded mb-2" style={{ backgroundColor: '#2a2a2a' }} />
                <div className="h-2 w-full rounded" style={{ backgroundColor: '#2a2a2a' }} />
              </div>
            ))}
          </div>
        </div>
      )}

      {result && amenityData && (
        <AddressResults metrics={result} onUpdate={updateResult} radiusControl={radiusControl} />
      )}
    </div>
  )
}
