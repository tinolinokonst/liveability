declare global {
  interface Window {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    google?: any
    /** Called by the Maps JS API when the key is rejected (see below) */
    gm_authFailure?: () => void
  }
}

// Google Maps only powers the suggestions under the search boxes; the search
// itself is geocoded on our server. So a Maps failure must never block the
// search. When the key is rejected (API not enabled on the project, referrer
// not allowed, billing off, quota spent), the Places Autocomplete widget
// disables its input, replaces the placeholder with "Oops! Something went
// wrong." and shows a warning icon in it, which mid-typing looks like the box
// froze. We detect that, hand the input back to the person, and stop using
// Maps for the rest of the page's life.

let loadPromise: Promise<void> | null = null
let failed = false
const failureListeners = new Set<() => void>()

export function googleMapsFailed(): boolean {
  return failed
}

/** Runs cb once Maps has failed (immediately if it already has). Returns an unsubscribe. */
export function onGoogleMapsFailure(cb: () => void): () => void {
  if (failed) {
    cb()
    return () => {}
  }
  failureListeners.add(cb)
  return () => { failureListeners.delete(cb) }
}

export function markGoogleMapsFailed(reason: string): void {
  if (failed) return
  failed = true
  console.warn(`[maps] Google Maps unavailable (${reason}); address suggestions are off, search still works`)
  for (const cb of failureListeners) {
    try { cb() } catch { /* one listener must not stop the rest */ }
  }
  failureListeners.clear()
}

/** True when the Autocomplete widget has put this input into its error state */
export function isAutocompleteErrorState(input: HTMLInputElement): boolean {
  return input.classList.contains('gm-err-autocomplete') || input.disabled
}

/**
 * Undo what a failed Autocomplete did to the input: detach Google's listeners,
 * remove its suggestion list, re-enable the input, remove the error icon and
 * restore our placeholder.
 */
export function releaseAutocompleteInput(input: HTMLInputElement, placeholder: string): void {
  try { window.google?.maps?.event?.clearInstanceListeners(input) } catch { /* not loaded */ }
  document.querySelectorAll('.pac-container').forEach(el => el.remove())
  input.disabled = false
  input.classList.remove('gm-err-autocomplete')
  input.style.backgroundImage = ''
  input.placeholder = placeholder
}

export function loadGoogleMapsScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('window is not available'))
  if (failed) return Promise.reject(new Error('Google Maps is unavailable'))
  if (window.google?.maps?.places) return Promise.resolve()
  if (loadPromise) return loadPromise

  loadPromise = new Promise((resolve, reject) => {
    const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY
    if (!key) {
      markGoogleMapsFailed('no browser key configured')
      reject(new Error('NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY is not configured'))
      return
    }

    // Google's documented hook for a rejected key. It fires for some key
    // errors only, so components also watch for the widget's error state.
    window.gm_authFailure = () => markGoogleMapsFailed('key rejected')

    const script = document.createElement('script')
    script.src = `https://maps.googleapis.com/maps/api/js?key=${key}&libraries=places`
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      markGoogleMapsFailed('script failed to load')
      reject(new Error('Failed to load Google Maps script'))
    }
    document.head.appendChild(script)
  })

  return loadPromise
}
