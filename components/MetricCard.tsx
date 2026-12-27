"use client"

import { useState } from 'react'
import { Info, LucideIcon } from 'lucide-react'
import { MetricKey } from '@/lib/metricInfo'
import { CrimeIncidentLocation, NearestAmenity, NearestEssentials } from '@/lib/types'
import MetricInfoModal from './MetricInfoModal'
import { RetryButton } from './RetrySource'
import { textColor } from '@/lib/colors'

interface MetricCardProps {
  label: string
  /** Null when there is no figure: the card then shows `noData`, without a rating */
  value: string | null
  score: number
  description?: string
  source?: string
  extra?: React.ReactNode
  metricKey?: MetricKey
  places?: NearestAmenity[]
  center?: { lat: number; lng: number }
  category?: string
  crimeIncidents?: CrimeIncidentLocation[]
  searchRadius?: number
  detail?: React.ReactNode
  comparison?: React.ReactNode
  nearestEssentials?: NearestEssentials
  icon?: LucideIcon
  /** A map built by the caller (passed through to the modal) */
  map?: React.ReactNode
  /** Replaces the metric's default sources in the modal */
  sources?: Array<{ label: string; url?: string }>
  /**
   * Set when the source failed: the source "Try again" loads. The card then
   * shows no value, rating or details, whatever the other props say.
   */
  unavailable?: string | false
  /** Shown in place of a null value */
  noData?: string
}

export function qualityColor(score: number): string {
  if (score >= 70) return '#22c55e'
  if (score >= 40) return '#f59e0b'
  return '#ef4444'
}

export function qualityLabel(score: number): string {
  if (score >= 70) return 'Good'
  if (score >= 40) return 'Fair'
  return 'Poor'
}

export default function MetricCard({ label, value, score, description, source, extra, metricKey, places, center, category, crimeIncidents, searchRadius, detail, comparison, nearestEssentials, icon: Icon, map, sources, unavailable, noData = 'Not in this report' }: MetricCardProps) {
  const [showInfo, setShowInfo] = useState(false)
  const color = qualityColor(score)
  const quality = qualityLabel(score)
  const hasValue = !unavailable && value !== null
  const clickable = !!metricKey && hasValue

  return (
    <>
      <div
        style={{ backgroundColor: '#1a1a1a', borderColor: '#2a2a2a' }}
        className={`rounded-xl border p-3.5 sm:p-4 flex flex-col gap-3 ${clickable ? 'cursor-pointer transition-colors hover:border-accent' : ''}`}
        onClick={clickable ? () => setShowInfo(true) : undefined}
        // A role="button" must open from the keyboard too, as CardShell does
        onKeyDown={clickable ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowInfo(true) } } : undefined}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
      >
        {/* On phones the rating drops below a label too long to sit beside it */}
        <div className="flex max-sm:flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <span style={{ color: '#a0a0a0' }} className="min-w-0 break-words text-[11px] sm:text-xs font-medium uppercase tracking-normal sm:tracking-wider flex items-center gap-1.5">
            {Icon && <Icon size={14} className="shrink-0" />}
            {label}
          </span>
          {hasValue && (
            <span
              className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full"
              style={{ color: textColor(color), backgroundColor: `${color}1a` }}
            >
              {quality}
            </span>
          )}
        </div>

        {!hasValue
          ? <div className="text-lg font-bold leading-snug" style={{ color: '#a0a0a0' }}>{unavailable ? 'Temporarily unavailable' : noData}</div>
          : <div className="text-2xl font-bold text-white">{value}</div>}

        {description && (
          <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed break-words">
            {description}
          </p>
        )}

        {unavailable ? <RetryButton source={unavailable} label={label} /> : hasValue && <>
          {extra}

          <div style={{ backgroundColor: '#2a2a2a' }} className="rounded-full h-1.5 w-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${score}%`, backgroundColor: color }}
            />
          </div>
        </>}

        {/* Cards sit in a two-column grid at 375px, so this line has ~130px:
            the text must be allowed to shrink and wrap beside the icon. */}
        {source && (
          <p style={{ color: '#a0a0a0' }} className="text-note flex items-start gap-1 -mb-1">
            <Info size={12} className="shrink-0 mt-px" />
            <span className="min-w-0 break-words">Source: {source}</span>
          </p>
        )}
      </div>

      {showInfo && clickable && metricKey && (
        <MetricInfoModal
          metricKey={metricKey}
          value={value}
          score={score}
          places={places}
          center={center}
          category={category}
          crimeIncidents={crimeIncidents}
          searchRadius={searchRadius}
          detail={detail}
          comparison={comparison}
          nearestEssentials={nearestEssentials}
          map={map}
          sources={sources}
          onClose={() => setShowInfo(false)}
        />
      )}
    </>
  )
}
