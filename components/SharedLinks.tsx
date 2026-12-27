"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Link2 } from 'lucide-react'
import { SENSITIVE_TEXT } from '@/lib/analytics'
import type { OwnSharedLink } from '@/lib/sharedReports'
import { MUTED, POOR_TEXT } from '@/lib/colors'

// The signed-in user's own share links (/r/<id>), on the Saved tab, each with a
// Delete button. Listing and deleting go through /api/share, which checks the
// session server side: a user only ever sees and deletes links they made.


function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export default function SharedLinks() {
  const [links, setLinks] = useState<OwnSharedLink[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/share', { cache: 'no-store' })
      .then(async res => {
        if (!res.ok) throw new Error()
        const body = (await res.json()) as { links: OwnSharedLink[] }
        if (!cancelled) setLinks(body.links)
      })
      .catch(() => { if (!cancelled) setError("Couldn't load your shared links.") })
    return () => { cancelled = true }
  }, [])

  async function handleDelete(id: string) {
    setDeletingId(id)
    setError(null)
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(id)}`, { method: 'DELETE' })
      // 404: already gone (expired, or deleted in another tab) — drop it from the list too
      if (!res.ok && res.status !== 404) throw new Error()
      setLinks(prev => prev?.filter(l => l.id !== id) ?? prev)
    } catch {
      setError("Couldn't delete the link. Please try again.")
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section className="mt-10">
      <h2 className="text-white font-bold mb-1">Shared links</h2>
      <p style={{ color: MUTED }} className="text-xs mb-4">
        Anyone with one of these links can open its report. Links expire 12 months after you
        create them; delete one to stop it working now.
      </p>

      {error && (
        <div className="rounded-xl px-4 py-3 mb-3 text-sm text-poor" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
          {error}
        </div>
      )}

      {links === null && !error && <p style={{ color: MUTED }} className="text-sm">Loading…</p>}

      {links?.length === 0 && (
        <p style={{ color: MUTED }} className="text-sm">
          You haven&apos;t shared any reports yet. Use Share on a report to create a link.
        </p>
      )}

      {links && links.length > 0 && (
        <ul className="flex flex-col gap-2">
          {links.map(link => (
            <li
              key={link.id}
              className="rounded-xl p-4 flex flex-wrap items-center justify-between gap-3"
              style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1 basis-56">
                <Link2 size={14} className="shrink-0 mt-0.5" style={{ color: MUTED }} />
                <div className="min-w-0">
                  <Link
                    href={`/r/${link.id}`}
                    target="_blank"
                    className={`text-white font-semibold text-sm leading-tight break-words hover:underline ${SENSITIVE_TEXT}`}
                  >
                    {link.address}
                  </Link>
                  <p className="text-xs mt-0.5" style={{ color: MUTED }}>
                    Shared {formatDate(link.created_at)} · expires {formatDate(link.expires_at)}
                  </p>
                </div>
              </div>
              <button
                onClick={() => handleDelete(link.id)}
                disabled={deletingId === link.id}
                className="px-3 py-1.5 text-xs rounded-lg font-semibold transition-all disabled:opacity-50"
                style={{ backgroundColor: '#2a2a2a', color: POOR_TEXT, border: '1px solid #3a3a3a' }}
              >
                {deletingId === link.id ? 'Deleting...' : 'Delete'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
