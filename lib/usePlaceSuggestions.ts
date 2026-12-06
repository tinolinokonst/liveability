"use client"

import { useEffect, useRef, useState } from 'react'
import { googleMapsFailed, isPermanentMapsError, loadPlacesLibrary, markGoogleMapsFailed } from './googleMaps'

const DEBOUNCE_MS = 250

export interface PlaceSuggestion {
  id: string
  /** "Bahnhofstrasse 1" */
  main: string
  /** "Zürich, Switzerland" (empty for a country-level result) */
  secondary: string
  /** The whole suggestion: "Bahnhofstrasse 1, Zürich, Switzerland" */
  text: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  prediction: any
}

export interface PlaceSuggestionOptions {
  /** ISO country codes, lower case: ['ch', 'us'] */
  regionCodes: string[]
  /** Places primary types, or a collection such as '(regions)' */
  primaryTypes?: string[]
  /** Drop suggestions that don't fit (e.g. outside the chosen US state) */
  filter?: (s: PlaceSuggestion) => boolean
  max?: number
  minLength?: number
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const textOf = (t: any): string => (t ? (typeof t.text === 'string' ? t.text : String(t)) : '')

/**
 * Google Places (New) suggestions for what the person has typed, for our own
 * suggestion list. Pass the typed text only (not a value set by picking a
 * suggestion), or the pick itself triggers another billed request. Pass null
 * options to switch suggestions off.
 *
 * Billing: all requests between the first keystroke and resolve() share one
 * session token, and resolve() ends the session with a Place Details call,
 * so a search costs one Place Details request instead of one autocomplete
 * request per keystroke.
 */
export function usePlaceSuggestions(input: string, options: PlaceSuggestionOptions | null) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([])
  const tokenRef = useRef<unknown>(null)
  const requestId = useRef(0)
  const optionsRef = useRef(options)
  optionsRef.current = options
  const optionsKey = options ? `${options.regionCodes.join(',')}|${options.primaryTypes?.join(',') ?? ''}` : ''

  useEffect(() => {
    const id = ++requestId.current
    const opts = optionsRef.current
    const text = input.trim()
    if (!opts || text.length < (opts.minLength ?? 2) || googleMapsFailed()) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        const places = await loadPlacesLibrary()
        tokenRef.current ??= new places.AutocompleteSessionToken()
        const { suggestions: raw } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: text,
          sessionToken: tokenRef.current,
          includedRegionCodes: opts.regionCodes,
          ...(opts.primaryTypes ? { includedPrimaryTypes: opts.primaryTypes } : {}),
        })
        if (id !== requestId.current) return
        const list = raw
          .map(s => s.placePrediction)
          .filter(Boolean)
          .map((p): PlaceSuggestion => ({
            id: p.placeId,
            main: textOf(p.mainText) || textOf(p.text),
            secondary: textOf(p.secondaryText),
            text: textOf(p.text),
            prediction: p,
          }))
          .filter(s => !opts.filter || opts.filter(s))
          .slice(0, opts.max ?? 5)
        setSuggestions(list)
      } catch (err) {
        if (id !== requestId.current) return
        setSuggestions([])
        if (isPermanentMapsError(err)) markGoogleMapsFailed(err instanceof Error ? err.message.slice(0, 120) : 'request refused')
        else console.warn('[maps] suggestions request failed:', err)
      }
    }, DEBOUNCE_MS)
    return () => clearTimeout(timer)
  }, [input, optionsKey])

  /**
   * The suggestion's full formatted address ("Bahnhofstrasse 1, 8001 Zürich,
   * Switzerland"), which also ends the billing session. Falls back to the
   * suggestion's own text if Place Details fails.
   */
  async function resolve(s: PlaceSuggestion): Promise<string> {
    requestId.current++
    tokenRef.current = null
    setSuggestions([])
    try {
      const place = s.prediction.toPlace()
      await place.fetchFields({ fields: ['formattedAddress'] })
      return place.formattedAddress || s.text
    } catch (err) {
      console.warn('[maps] place details failed:', err)
      return s.text
    }
  }

  return { suggestions, resolve }
}
