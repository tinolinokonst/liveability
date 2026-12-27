"use client"

// Share a report as a public, read-only link (/r/<id>). The link is created
// on the first click (POST /api/share) and reused after that. The system
// share sheet is used where there is one, otherwise the link is copied with a
// "Link copied" toast (<ToastHost /> must be on the page).
//
// Safari only allows navigator.share / clipboard during a user gesture, and
// the wait for /api/share can outlast it. Then the button turns into "Share
// link ready": the next tap shares the already-made link at once.

import { useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { capture } from '@/lib/analytics'
import type { CountryCode } from '@/lib/country'
import { notify } from './Toast'
import { ACCENT } from '@/lib/colors'

interface ShareButtonProps {
  country: CountryCode
  /**
   * Where the report is. Omit when `url` is already known (on a shared
   * report). The server looks the address up itself from these coordinates.
   */
  report?: { lat: number; lng: number }
  url?: string
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

export default function ShareButton({ country, report, url: knownUrl }: ShareButtonProps) {
  const [state, setState] = useState<'idle' | 'creating' | 'ready'>('idle')
  // The link made for this report. Give the button a key per report so a new
  // report gets a new link.
  const urlRef = useRef<string | null>(knownUrl ?? null)

  async function createLink(): Promise<string | null> {
    if (!report) return null
    const res = await fetch('/api/share', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: report.lat, lng: report.lng, country }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok || typeof data.url !== 'string') throw new Error(data.error ?? 'Could not create the link')
    return data.url
  }

  /** Share sheet, else clipboard. False when the browser refused (no user gesture left). */
  async function deliver(url: string): Promise<boolean> {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'Liveability report', url })
        capture('report_shared', { country })
        return true
      } catch (e) {
        if (isAbort(e)) return true // they closed the sheet: nothing to do
        // NotAllowedError and friends: fall through to the clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      capture('report_shared', { country })
      notify('Link copied')
      return true
    } catch {
      return false
    }
  }

  async function handleClick() {
    if (state === 'creating') return
    let url = urlRef.current
    if (!url) {
      setState('creating')
      try {
        url = await createLink()
      } catch (e) {
        setState('idle')
        notify(e instanceof Error ? e.message : 'Could not create the link')
        return
      }
      if (!url) { setState('idle'); return }
      urlRef.current = url
    }
    const ok = await deliver(url)
    setState(ok ? 'idle' : 'ready')
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={state === 'creating'}
      className="px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50 inline-flex items-center gap-1.5"
      style={{ backgroundColor: '#2a2a2a', border: `1px solid ${state === 'ready' ? ACCENT : '#3a3a3a'}` }}
    >
      <Share2 size={14} />
      {state === 'creating' ? 'Creating link...' : state === 'ready' ? 'Share link ready' : 'Share'}
    </button>
  )
}
