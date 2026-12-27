import { SENSITIVE_TEXT } from '@/lib/analytics'
import type { AddressMetrics } from '@/lib/types'

interface ResultsHeaderProps {
  /** The address or area name, under `eyebrow` */
  title: React.ReactNode
  /** Small line over the title; null for none */
  eyebrow?: string | null
  /** Rendered above "Results for", e.g. a back link */
  above?: React.ReactNode
  /** Rendered under the title, e.g. saved date or neighbourhood link */
  below?: React.ReactNode
  /** Stays beside the title at every width */
  aside?: React.ReactNode
  /** Score and action buttons on the right */
  actions?: React.ReactNode
}

/** The commune a Swiss report's point lies in; nothing when the lookup had no answer */
export function CommuneLine({ data }: { data: AddressMetrics['censusData'] }) {
  if (!data?.available || !data.commune) return null
  return (
    <p className={`text-note mt-1 ${SENSITIVE_TEXT}`} style={{ color: '#a0a0a0' }}>
      Commune: {data.commune}{data.canton && ` (${data.canton})`} · swisstopo
    </p>
  )
}

// Shared by the address search, saved address and neighbourhood views. The
// row wraps instead of forcing title and actions onto one line: at phone widths
// two action buttons alone are wider than the container, and the old
// non-wrapping row pushed the last button ("Add to comparison", "Remove") past
// the right edge. min-w-0 lets a long address wrap rather than widen the row.
// The title is always an address or a place name, so it is masked in session
// replays (SENSITIVE_TEXT).
export default function ResultsHeader({ title, eyebrow = 'Results for', above, below, aside, actions }: ResultsHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className={`min-w-0 flex-1 ${aside ? 'basis-40' : 'basis-56'}`}>
        {above}
        {eyebrow && <p style={{ color: '#a0a0a0' }} className="text-xs mb-1">{eyebrow}</p>}
        <p className={`text-white font-semibold text-sm break-words ${SENSITIVE_TEXT}`}>{title}</p>
        {below}
      </div>
      {aside && <div className="shrink-0 lg:order-last">{aside}</div>}
      {actions && (
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 max-w-full">
          {actions}
        </div>
      )}
    </div>
  )
}
