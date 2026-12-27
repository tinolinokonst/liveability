"use client"

import { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, Check, Search } from 'lucide-react'
import UsResults from './UsResults'
import { ViewSwap } from './motion'
import SuggestionList from './SuggestionList'
import { usePlaceSuggestions, type PlaceSuggestion } from '@/lib/usePlaceSuggestions'
import { geocodeAddress } from '@/lib/geocoding'
import { dashboardPath, GuestLimitError, GUEST_LIMIT_MESSAGE } from '@/lib/guest'
import { useSignupPrompt } from './SignupPrompt'
import { fetchSavedAddresses, isUsArea, sameUsArea, saveUsArea } from '@/lib/savedAddresses'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import { predictionInState, US_STATES, usStateByAbbr, type UsState } from '@/lib/usStates'
import { US_AREA_REFS } from '@/lib/usAreaIndex'
import type { GeoLocation } from '@/lib/types'
import { MUTED, POOR_TEXT } from '@/lib/colors'

const MAX_SUGGESTIONS = 6

interface OpenArea { label: string; state: string; location: GeoLocation }
type SaveState = 'idle' | 'checking' | 'saving' | 'saved' | 'error'

const fieldStyle = { backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }

/**
 * The US side of the Areas tab: pick a state, then a city, town, neighborhood
 * or ZIP code in it, and see that area in the US results view (the same one a
 * US address gets). Suggestions come from Google Places, filtered to the
 * chosen state; the pick is then geocoded and its Census state checked, so an
 * area can only open if it really lies in that state.
 */
export default function UsAreaFinder({ userId }: { userId: string | null }) {
  const promptSignup = useSignupPrompt()
  const [stateAbbr, setStateAbbr] = useState('')
  const [query, setQuery] = useState('')
  // What the person typed (a pick sets `query` too, but mustn't ask Google again)
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [opening, setOpening] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [area, setArea] = useState<OpenArea | null>(null)
  const [save, setSave] = useState<SaveState>('idle')
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const state = usStateByAbbr(stateAbbr)
  const profiled = state ? US_AREA_REFS.filter(a => a.state === state.abbr) : []

  // Whether the open area is already in Saved Addresses (the same place, picked again)
  useEffect(() => {
    if (!area || !userId) { setSave('idle'); return }
    let cancelled = false
    setSave('checking')
    fetchSavedAddresses()
      .then(all => { if (!cancelled) setSave(all.some(a => isUsArea(a) && sameUsArea(a, area.location)) ? 'saved' : 'idle') })
      .catch(() => { if (!cancelled) setSave('idle') })
    return () => { cancelled = true }
  }, [area, userId])

  async function handleSave() {
    if (!area || !userId || save === 'saving' || save === 'saved') return
    setSave('saving')
    try {
      await saveUsArea(userId, area)
      setSave('saved')
      capture('address_saved')
    } catch {
      setSave('error')
    }
  }

  // Suggestions for the typed text, within the chosen state. The state's name
  // goes into the query so Google looks there first; suggestions elsewhere
  // are then dropped.
  const { suggestions: found, resolve } = usePlaceSuggestions(state ? `${typed.trim()}, ${state.name}` : '', state && typed.trim().length >= 2 ? {
    regionCodes: ['us'],
    primaryTypes: ['(regions)'],
    filter: s => predictionInState(s.text.split(','), state),
    max: MAX_SUGGESTIONS,
  } : null)
  const suggestions = found.map(s => ({ ...s, secondary: s.secondary.replace(/, USA$/, '') }))
  useEffect(() => { setActive(found.length ? 0 : -1) }, [found])

  function chooseState(abbr: string) {
    setStateAbbr(abbr)
    setQuery('')
    setTyped('')
    setError(null)
    // Straight on to the second step
    if (abbr) requestAnimationFrame(() => inputRef.current?.focus())
  }

  async function openArea(label: string, address: string, s: UsState) {
    setOpen(false)
    setOpening(true)
    setError(null)
    try {
      const location = await geocodeAddress(address)
      if (!location || location.country !== 'US') {
        setError(`We couldn't find that place in ${s.name}. Try another name or a ZIP code.`)
        return
      }
      // The Census state is the authority: an area must lie in the chosen state
      const actual = location.us?.stateAbbr
      if (actual && actual !== s.abbr) {
        setError(`That place is in ${usStateByAbbr(actual)?.name ?? actual}, not ${s.name}. Pick one in ${s.name}, or switch the state.`)
        return
      }
      setArea({ label, state: s.abbr, location })
    } catch (err) {
      setError(err instanceof GuestLimitError ? GUEST_LIMIT_MESSAGE : 'Search is temporarily unavailable. Please try again.')
    } finally {
      setOpening(false)
    }
  }

  async function pick(sugg: PlaceSuggestion) {
    if (!state) return
    const s = state
    setOpen(false)
    setTyped('')
    setQuery(sugg.main)
    const label = sugg.secondary ? `${sugg.main}, ${sugg.secondary}` : sugg.main
    openArea(label, await resolve(sugg), s)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i + 1) % suggestions.length) }
    else if (e.key === 'ArrowUp' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i <= 0 ? suggestions.length - 1 : i - 1)) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (open && suggestions[active]) pick(suggestions[active])
      else if (state && query.trim()) openArea(query.trim(), `${query.trim()}, ${state.name}, USA`, state)
    } else if (e.key === 'Escape') setOpen(false)
  }

  const showList = open && suggestions.length > 0

  return (
    <ViewSwap viewKey={area ? `area:${area.location.lat},${area.location.lng}` : 'search'} depth={area ? 1 : 0}>
      {area ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <button
              onClick={() => setArea(null)}
              className="text-xs transition-colors flex items-center gap-1"
              style={{ color: '#a0a0a0' }}
            >
              <ArrowLeft size={14} /> Back to area search
            </button>
            <span className={`text-sm font-semibold text-white ${SENSITIVE_TEXT}`}>{area.label}</span>
            {(
              <button
                onClick={() => userId
                  ? handleSave()
                  : promptSignup('save', {
                      title: 'Save this area',
                      next: dashboardPath({ tab: 'neighborhoods', areaCountry: 'US' }),
                      pending: { action: 'save-us-area', label: area.label, state: area.state, location: area.location },
                    })}
                disabled={save === 'checking' || save === 'saving' || save === 'saved'}
                className="ml-auto px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50 inline-flex items-center gap-1.5"
                style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
              >
                {save === 'saved' ? <>Saved <Check size={14} /></> : save === 'saving' ? 'Saving...' : 'Save this area'}
              </button>
            )}
          </div>
          {save === 'error' && (
            <p className="text-xs" style={{ color: POOR_TEXT }} role="alert">Couldn&apos;t save this area. Please try again.</p>
          )}
          <UsResults location={area.location} />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium" style={{ color: '#a0a0a0' }}>1. State</span>
              <select
                value={stateAbbr}
                onChange={e => chooseState(e.target.value)}
                className="h-12 px-3 rounded-xl text-sm text-white outline-none focus:ring-2 focus:ring-accent"
                style={{ ...fieldStyle, color: stateAbbr ? 'white' : '#a0a0a0' }}
              >
                <option value="">Choose a state</option>
                {US_STATES.map(s => <option key={s.abbr} value={s.abbr}>{s.name}</option>)}
              </select>
            </label>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${listId}-input`} className="text-xs font-medium" style={{ color: state ? '#a0a0a0' : MUTED }}>
                2. Area{state ? ` in ${state.name}` : ''}
              </label>
              <div className="relative">
                <div className="flex items-center rounded-xl px-3 focus-within:ring-2 focus-within:ring-accent" style={{ ...fieldStyle, opacity: state ? 1 : 0.5 }}>
                  <Search size={15} className="shrink-0" style={{ color: MUTED }} />
                  <input
                    ref={inputRef}
                    id={`${listId}-input`}
                    type="text"
                    role="combobox"
                    aria-expanded={showList}
                    aria-controls={`${listId}-list`}
                    aria-autocomplete="list"
                    aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
                    autoComplete="off"
                    disabled={!state || opening}
                    value={query}
                    onChange={e => { setQuery(e.target.value); setTyped(e.target.value); setOpen(true); setError(null) }}
                    onFocus={() => setOpen(true)}
                    onBlur={() => setTimeout(() => setOpen(false), 120)}
                    onKeyDown={onKeyDown}
                    placeholder={state ? 'City, town, neighborhood or ZIP code' : 'Choose a state first'}
                    className="flex-1 min-w-0 bg-transparent px-2 h-12 text-base sm:text-sm text-white outline-none placeholder-muted disabled:cursor-not-allowed"
                  />
                </div>

                <SuggestionList id={`${listId}-list`} show={showList} suggestions={suggestions} active={active} onPick={pick} onHover={setActive} />
              </div>
            </div>
          </div>

          {opening && <p className="text-sm" style={{ color: '#a0a0a0' }} role="status">Opening area…</p>}

          {error && (
            <div className="rounded-xl px-4 py-3 text-sm" style={{ backgroundColor: '#ef44441a', color: POOR_TEXT, border: '1px solid #ef444433' }} role="alert">
              {error}
            </div>
          )}

          {state && profiled.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-xs" style={{ color: MUTED }}>Or start with an area we&apos;ve profiled in {state.name}:</p>
              <div className="flex flex-wrap gap-2">
                {profiled.map(a => (
                  <button
                    key={a.name}
                    type="button"
                    disabled={opening}
                    onClick={() => openArea(a.name, a.address, state)}
                    className="text-xs px-3 py-1.5 rounded-full transition-colors hover:border-accent disabled:opacity-50"
                    style={{ color: '#e0e0e0', backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }}
                  >
                    {a.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {!state && (
            <p className="text-xs" style={{ color: MUTED }}>
              Every US area gets the same data as a US address: Liveability Score, budget, schools, transit, safety,
              air quality, flood and other risks.
            </p>
          )}
        </div>
      )}
    </ViewSwap>
  )
}
