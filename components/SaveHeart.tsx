"use client"

// The heart on a report. Signed in, it shows whether this place is saved and
// toggles it; for guests the parent opens the sign-up prompt instead (see
// AddressSearch and SharedReport, which also finish a pending save after
// sign-up). Saving itself stays with the parent, which has the results.

import { useCallback, useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { deleteSavedAddress, findSavedNear } from '@/lib/savedAddresses'
import { ACCENT } from '@/lib/colors'

/**
 * Saved state for the place at `point`, for a signed-in user: the saved row's
 * id (null when not saved), re-checked whenever the point or user changes.
 */
export function useSavedState(userId: string | null | undefined, point: { lat: number; lng: number } | null) {
  const [savedId, setSavedId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const lat = point?.lat
  const lng = point?.lng

  useEffect(() => {
    setSavedId(null)
    if (!userId || lat === undefined || lng === undefined) return
    let cancelled = false
    findSavedNear(lat, lng)
      .then(id => { if (!cancelled && id) setSavedId(id) })
      .catch(() => { /* shown as not saved; saving still works */ })
    return () => { cancelled = true }
  }, [userId, lat, lng])

  const remove = useCallback(async () => {
    if (!savedId) return
    setBusy(true)
    try {
      await deleteSavedAddress(savedId)
      setSavedId(null)
    } finally {
      setBusy(false)
    }
  }, [savedId])

  return { savedId, setSavedId, busy, setBusy, remove }
}

export default function SaveHeart({ saved, busy, onClick }: { saved: boolean; busy?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-pressed={saved}
      aria-label={saved ? 'Saved. Remove from saved addresses' : 'Save this address'}
      title={saved ? 'Remove from saved addresses' : 'Save this address'}
      className="px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all disabled:opacity-50 inline-flex items-center gap-1.5"
      style={{ backgroundColor: saved ? '#f973161a' : '#2a2a2a', border: `1px solid ${saved ? '#f9731666' : '#3a3a3a'}` }}
    >
      <Heart size={14} fill={saved ? ACCENT : 'none'} style={{ color: saved ? ACCENT : 'white' }} />
      {busy ? (saved ? 'Removing...' : 'Saving...') : saved ? 'Saved' : 'Save'}
    </button>
  )
}
