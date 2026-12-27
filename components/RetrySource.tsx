"use client"

// "Try again" on a card whose source was temporarily unavailable. The report
// provides how one source is reloaded; a card only names its source. One
// request per click and nothing automatic, so the API's rate limits hold.

import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'

export type RetryOutcome = 'ok' | 'failed' | 'limited'

interface RetryState {
  retry(source: string): void
  busy: ReadonlySet<string>
  notes: Readonly<Record<string, string>>
}

const RetryContext = createContext<RetryState | null>(null)

const NOTE: Record<Exclude<RetryOutcome, 'ok'>, string> = {
  failed: 'Still unavailable.',
  limited: 'Too many requests. Please wait before trying again.',
}

/** reload fetches one source and updates the report with it; it never throws */
export function RetryProvider({ reload, children }: { reload: (source: string) => Promise<RetryOutcome>; children: React.ReactNode }) {
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set())
  const [notes, setNotes] = useState<Record<string, string>>({})
  // Several cards can share a source (the US risk cards): one request between them
  const running = useRef(new Set<string>())

  const retry = useCallback(async (source: string) => {
    if (running.current.has(source)) return
    running.current.add(source)
    setBusy(new Set(running.current))
    const outcome = await reload(source)
    running.current.delete(source)
    setBusy(new Set(running.current))
    setNotes(prev => ({ ...prev, [source]: outcome === 'ok' ? '' : NOTE[outcome] }))
  }, [reload])

  const value = useMemo(() => ({ retry, busy, notes }), [retry, busy, notes])
  return <RetryContext.Provider value={value}>{children}</RetryContext.Provider>
}

/** Renders nothing where the report can't be updated (no provider) */
export function RetryButton({ source, label }: { source: string; label: string }) {
  const ctx = useContext(RetryContext)
  if (!ctx) return null
  const busy = ctx.busy.has(source)
  const note = ctx.notes[source]
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <button
        type="button"
        // The card around it may open its details on click or Enter
        onClick={e => { e.stopPropagation(); ctx.retry(source) }}
        onKeyDown={e => e.stopPropagation()}
        disabled={busy}
        aria-label={`Try again: ${label}`}
        className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-all disabled:opacity-50"
        style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
      >
        {busy ? 'Trying...' : 'Try again'}
      </button>
      <span className="text-note" style={{ color: '#a0a0a0' }} role="status">{!busy && note}</span>
    </span>
  )
}
