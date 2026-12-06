declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any
    /** Called by the Maps JS API when the key is rejected */
    gm_authFailure?: () => void
    /** The loader's callback (loading=async needs one) */
    __liveabilityMapsReady?: () => void
  }
}

// Google Maps only powers the suggestions under the search boxes, through the
// Places API (New) data API (AutocompleteSuggestion). The search itself is
// geocoded on our server, and our own input and suggestion list render
// everything, so a Maps failure can only ever mean "no suggestions": nothing
// Google does can disable the input. Once the key is rejected we stop calling
// Google for the rest of the page's life.

// The parts of the places library we use. Typed loosely: @types/google.maps
// isn't a dependency, and these two classes are the whole surface.
export interface PlacesLibrary {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  AutocompleteSuggestion: { fetchAutocompleteSuggestions(request: Record<string, unknown>): Promise<{ suggestions: any[] }> }
  AutocompleteSessionToken: new () => unknown
}

let scriptPromise: Promise<void> | null = null
let placesPromise: Promise<PlacesLibrary> | null = null
let failed = false

export function googleMapsFailed(): boolean {
  return failed
}

export function markGoogleMapsFailed(reason: string): void {
  if (failed) return
  failed = true
  console.warn(`[maps] Google Maps unavailable (${reason}); address suggestions are off, search still works`)
}

/**
 * Errors that won't go away on retry: the key isn't allowed to call Places
 * (API not enabled, API restrictions, referrer, billing). A network blip or a
 * single bad request is not one of these.
 */
export function isPermanentMapsError(err: unknown): boolean {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err)
  return /PERMISSION_DENIED|API_KEY|ApiTarget|ApiNotActivated|RefererNotAllowed|not authorized|has not been used|is disabled|billing/i.test(msg)
}

function loadGoogleMapsScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('window is not available'))
  if (failed) return Promise.reject(new Error('Google Maps is unavailable'))
  if (window.google?.maps?.importLibrary) return Promise.resolve()
  if (scriptPromise) return scriptPromise

  scriptPromise = new Promise((resolve, reject) => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY
    if (!key) {
      markGoogleMapsFailed('no browser key configured')
      reject(new Error('NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is not configured'))
      return
    }

    // Google's documented hook for a rejected key
    window.gm_authFailure = () => markGoogleMapsFailed('key rejected')
    window.__liveabilityMapsReady = () => resolve()

    const script = document.createElement('script')
    // loading=async: Google's recommended loader; libraries come in through
    // importLibrary() below rather than a libraries= parameter
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&loading=async&callback=__liveabilityMapsReady`
    script.async = true
    script.onerror = () => {
      scriptPromise = null
      markGoogleMapsFailed('script failed to load')
      reject(new Error('Failed to load Google Maps script'))
    }
    document.head.appendChild(script)
  })

  return scriptPromise
}

/** The Places library (loads the Maps script on first use) */
export function loadPlacesLibrary(): Promise<PlacesLibrary> {
  if (failed) return Promise.reject(new Error('Google Maps is unavailable'))
  placesPromise ??= loadGoogleMapsScript()
    .then(() => window.google.maps.importLibrary('places') as Promise<PlacesLibrary>)
    .catch(err => {
      placesPromise = null
      throw err
    })
  return placesPromise
}
