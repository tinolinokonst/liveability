"use client"

import { useState, useEffect, useMemo, useCallback } from 'react'
import { StaggerGrid, StaggerItem, StaggerScope } from './motion'
import { Sun, Volume2, Leaf, DollarSign } from 'lucide-react'
import { AddressMetrics, AmenityPlaces, NearestAmenity, TransitCHResult } from '@/lib/types'
import { roundKm, formatDistance } from '@/lib/format'
import { getSwissAverages, SWISS_AREAS } from '@/lib/neighborhoods'
import { formatDepartureTime, formatStationDistance, loadTransitCh, stationCountLabel } from '@/lib/transitCh'
import type { MetricKey } from '@/lib/metricInfo'
import MetricCard, { qualityLabel } from './MetricCard'
import NearestEssentials, { ESSENTIAL_CATEGORIES } from './NearestEssentials'
import { MonthlyBudgetCard } from './MonthlyBudget'
import { ContaminationCard, HazardCard, hazardHasMap, hazardOverlay, RadonCard, siteMarkers } from './RiskCards'
import { swissHazardCards, swissHazardLayers } from './SwissHazardCards'
import { nearestFromEssentials } from './MetricInfoModal'
import { useFeatureFlags } from './FeatureFlags'
import { RetryProvider, type RetryOutcome } from './RetrySource'
import ReportLayout, { type ReportSection } from './report/ReportLayout'
import { MapCard } from './report/ReportContext'
import type { RatedCard, ReportLayers, ReportMapLayer } from './report/layers'
import { contaminationPenalty, hazardPenalty, missingRisks, refetchRisk, withRisks, type RiskSource } from '@/lib/risks'
import { airFields, missingMetrics, safetyFields, withAmenities, withSources, withTransit } from '@/lib/metrics'
import { loadAQI } from '@/lib/airquality'
import { loadCrimeScore } from '@/lib/crime'
import { loadNoise } from '@/lib/noise'
import { loadSunlight } from '@/lib/sunlight'
import { loadAmenityScores } from '@/lib/overpass'
import { loadNearestEssentials } from '@/lib/nearest'
import { bestAndWorst, NOT_ENOUGH_DATA, notIncludedLine, type SummaryMetric } from '@/lib/scoreSummary'
import { radonPenalty, RADON_BAND_INFO } from '@/lib/radon'
import { ACCENT, textColor } from '@/lib/colors'

interface AddressResultsProps {
  metrics: AddressMetrics
  /**
   * Lets "Try again" on an unavailable card update the report. A function of
   * the current metrics, so two sources retried at once both land. Without it
   * the cards have no button.
   */
  onUpdate?: (update: (current: AddressMetrics) => AddressMetrics) => void
  /** The amenity radius selector, shown at the top of Daily life (address search only) */
  radiusControl?: React.ReactNode
}

const NA = 'Not in this report. Refresh to load it.'
const UNAVAILABLE = 'Temporarily unavailable. Please try again shortly.'
const NO_DATA_HERE = 'No data here'
const AMENITIES_DOWN = 'Temporarily unavailable: OpenStreetMap didn\'t answer, so we can\'t say what is nearby.'

/** Searched over the same distance whatever the amenity radius is (app/api/overpass) */
const FIXED_RADIUS = { parking: 400, bank: 800, library: 1600, worship: 1600 } as const

const EMPTY_PLACES: AmenityPlaces = {
  grocery: [],
  transit: [],
  park: [],
  school: [],
  healthcare: [],
  dining: [],
  library: [],
  bank: [],
  worship: [],
  parking: [],
}

// ─── helpers ────────────────────────────────────────────────────────────────

/** "1 park", "3 parks"; null when there is no figure (MetricCard then says so) */
function fmtCount(count: number | null | undefined, one: string, many = `${one}s`): string | null {
  return count == null ? null : `${count} ${count === 1 ? one : many}`
}

function fmtScore(score: number | null | undefined): string | null {
  return score == null ? null : `${score}/100`
}

export function nearestLabel(nearest: NearestAmenity | null | undefined): string | undefined {
  if (!nearest) return undefined
  return `Nearest: ${nearest.name} — ${formatDistance(nearest.distanceKm)}`
}

function isAre(count: number): string {
  return count === 1 ? 'is' : 'are'
}

function radiusLabel(meters: number): string {
  return meters >= 1000 ? `${meters / 1000}km` : `${meters}m`
}

function joinAnd(items: string[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`
}

const AQI_INFO: Record<string, { quality: string; risk: string }> = {
  Good: { quality: 'satisfactory', risk: 'little or no risk' },
  Moderate: { quality: 'acceptable', risk: 'a moderate health concern for sensitive groups' },
  'Unhealthy for Sensitive Groups': { quality: 'a concern for sensitive groups', risk: 'increased risk of effects for sensitive groups' },
  Unhealthy: { quality: 'unhealthy', risk: 'increased risk of effects for everyone' },
  'Very Unhealthy': { quality: 'very unhealthy', risk: 'a health alert, with everyone likely affected' },
  Hazardous: { quality: 'hazardous', risk: 'serious risk of health effects for the entire population' },
}

// `total` is the full count: `places` only holds the nearest few
function placesParagraph(places: NearestAmenity[] | undefined, total: number, label: string, radiusMeters: number): React.ReactNode {
  if (!places || places.length === 0) return null
  const radiusStr = radiusLabel(radiusMeters)
  const shown = places.slice(0, 5)
  const items = shown.map(p => `${p.name} (${formatDistance(p.distanceKm)})`).join(', ')
  const more = total > shown.length ? `, + ${total - shown.length} more within ${radiusStr}` : ''
  return <p>{label} within {radiusStr}: {items}{more}.</p>
}

// Map pins for Swiss public transport stations: name + distance, plus the next
// three live departures in the popup
function transitStationMarkers(transit: TransitCHResult | undefined): NearestAmenity[] | null {
  if (!transit?.available || transit.stations.length === 0) return null
  return transit.stations.map(s => ({
    name: s.name,
    distanceKm: roundKm(s.distanceM / 1000),
    lat: s.lat,
    lng: s.lng,
    category: s.icon ?? 'station',
    popupLines: s.departures.slice(0, 3).map(d => `${d.line} → ${d.to} · ${formatDepartureTime(d.time)}`),
  }))
}

function combinedWalkabilityPlaces(places: AmenityPlaces | undefined): NearestAmenity[] {
  const safePlaces = places ?? EMPTY_PLACES
  return [...(safePlaces.grocery ?? []), ...(safePlaces.transit ?? []), ...(safePlaces.park ?? [])]
    .sort((a, b) => a.distanceKm - b.distanceKm)
}

function amenityDetail(
  nearest: NearestAmenity | null | undefined,
  count: number | null | undefined,
  nearestNoun: string,
  countSingular: string,
  countPlural: string,
  radiusMeters: number,
  places: NearestAmenity[] | undefined,
  placesLabel: string
): React.ReactNode {
  if (count === undefined) return <p>{NA}</p>
  if (count === null) return <p>{AMENITIES_DOWN}</p>

  const radiusStr = radiusLabel(radiusMeters)
  const countNoun = count === 1 ? countSingular : countPlural
  const summary = !nearest ? (
    <p>There are no {countPlural} within {radiusStr}.</p>
  ) : (
    <p>
      The nearest {nearestNoun} is <strong>{nearest.name}, {formatDistance(nearest.distanceKm)} away</strong>. There {isAre(count)}{' '}
      <strong>{count} {countNoun}</strong> within {radiusStr}.
    </p>
  )

  return (
    <>
      {summary}
      {placesParagraph(places, count, placesLabel, radiusMeters)}
    </>
  )
}

// ─── comparison context ──────────────────────────────────────────────────────

function ComparisonBlock({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="rounded-xl px-3 py-2.5 text-sm leading-relaxed"
      style={{ backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }}
    >
      <p className="font-semibold uppercase tracking-wider text-xs mb-0.5" style={{ color: ACCENT }}>
        How this compares
      </p>
      <p style={{ color: '#a0a0a0' }}>{children}</p>
    </div>
  )
}

const SWISS_AVGS = getSwissAverages()

function compareDir(score: number, avg: number): 'above' | 'below' | 'similar' {
  if (Math.abs(score - avg) < 5) return 'similar'
  return score > avg ? 'above' : 'below'
}

function colAqiCat(aqi: number): string {
  if (aqi > 200) return 'Very Unhealthy'
  if (aqi > 150) return 'Unhealthy'
  if (aqi > 100) return 'Unhealthy for Sensitive Groups'
  if (aqi > 50) return 'Moderate'
  return 'Good'
}

function avgComparison(label: string, score: number | null | undefined, avg: number): React.ReactNode {
  if (score == null) return null
  const dir = compareDir(score, avg)
  const diff = Math.abs(score - avg)
  const rel = dir === 'similar'
    ? `comparable to ${avg}/100, the average of our own estimates for ${SWISS_AREAS.length} Swiss cities`
    : `${diff} points ${dir} ${avg}/100, the average of our own estimates for ${SWISS_AREAS.length} Swiss cities`
  return <ComparisonBlock>{label} is <strong>{rel}</strong>.</ComparisonBlock>
}

export function buildComparison(metricKey: string, metrics: AddressMetrics): React.ReactNode {
  switch (metricKey) {
    case 'aqi': {
      const cityAqi = metrics.cityAqi
      const cityName = metrics.cityAqiName ?? 'the nearest major city'
      if (cityAqi == null || metrics.aqi == null) return null
      const diff = metrics.aqi - cityAqi
      const absDiff = Math.abs(diff)
      const colCat = colAqiCat(cityAqi)
      let rel: string
      if (absDiff < 5) {
        rel = `similar to the modeled ${cityAqi} (${colCat}) in the center of ${cityName}`
      } else if (diff < 0) {
        rel = `${absDiff} pts lower than the modeled ${cityAqi} (${colCat}) in the center of ${cityName} — better air`
      } else {
        rel = `${absDiff} pts higher than the modeled ${cityAqi} (${colCat}) in the center of ${cityName} — worse air`
      }
      return <ComparisonBlock>This AQI of <strong>{metrics.aqi}</strong> is <strong>{rel}</strong>.</ComparisonBlock>
    }
    case 'walkability':  return avgComparison('Walkability', metrics.walkabilityScore, SWISS_AVGS.walkability)
    case 'grocery':      return avgComparison('Grocery access', metrics.groceryScore, SWISS_AVGS.grocery)
    case 'transit':      return avgComparison('Transit access', metrics.transitScore, SWISS_AVGS.transit)
    case 'green':        return avgComparison('Green space', metrics.greenScore, SWISS_AVGS.green)
    case 'safety':       return avgComparison('Safety score', metrics.safetyScore, SWISS_AVGS.safety)
    case 'healthcare':   return avgComparison('Healthcare access', metrics.healthcareScore, SWISS_AVGS.healthcare)
    case 'school':       return avgComparison('Schools score', metrics.schoolScore, SWISS_AVGS.school)
    case 'dining':       return avgComparison('Dining score', metrics.diningScore, SWISS_AVGS.dining)
    default:             return null
  }
}

// ─── modal detail builders ───────────────────────────────────────────────────

export function buildDetail(metricKey: string, metrics: AddressMetrics): React.ReactNode {
  const places = metrics.places ?? EMPTY_PLACES
  const radius = metrics.radius ?? 800

  switch (metricKey) {
    case 'aqi': {
      if (metrics.aqi == null || metrics.aqiCategory == null) return <p>{metrics.aqiStatus === 'error' ? UNAVAILABLE : metrics.aqiStatus ? NO_DATA_HERE : NA}</p>
      const info = AQI_INFO[metrics.aqiCategory] ?? { quality: 'uncertain', risk: 'an uncertain level of risk' }
      return (
        <p>
          This area has an AQI of <strong>{metrics.aqi} ({metrics.aqiCategory})</strong>. Air quality is considered{' '}
          {info.quality}, and air pollution poses <strong>{info.risk}</strong>.
        </p>
      )
    }
    case 'walkability': {
      if (metrics.walkabilityScore === undefined || metrics.groceryCount === undefined || metrics.transitCount === undefined || metrics.parkCount === undefined) return <p>{NA}</p>
      if (metrics.walkabilityScore === null || metrics.groceryCount === null || metrics.transitCount === null || metrics.parkCount === null) return <p>{AMENITIES_DOWN}</p>
      const count = metrics.groceryCount + metrics.transitCount + metrics.parkCount
      const types: string[] = []
      if (metrics.groceryCount > 0) types.push('grocery stores')
      if (metrics.transitCount > 0) types.push('transit stops')
      if (metrics.parkCount > 0) types.push('green spaces')
      const including = types.length ? `, including ${joinAnd(types)}` : ''
      const combined = combinedWalkabilityPlaces(places)
      return (
        <>
          <p>
            This address has a walkability score of <strong>{metrics.walkabilityScore}/100</strong>. There {isAre(count)}{' '}
            <strong>{count} amenit{count === 1 ? 'y' : 'ies'}</strong> within an <strong>{radius}m</strong> walk{including}.
          </p>
          {placesParagraph(combined, count, 'Nearby amenities', radius)}
        </>
      )
    }
    case 'grocery':
      return amenityDetail(places?.grocery?.[0] ?? null, metrics.groceryCount, 'grocery store', 'grocery option', 'grocery options', radius, places?.grocery, 'Grocery stores')
    case 'transit': {
      const transit = metrics.transitCh

      // Live Swiss public transport data (transport.opendata.ch)
      if (transit?.available && transit.nearest) {
        const nearest = transit.nearest
        const nextDepartures = nearest.departures.slice(0, 6)
        return (
          <>
            <p>
              The nearest station is <strong>{nearest.name}</strong>,{' '}
              <strong>{formatStationDistance(nearest.distanceM)} away</strong>. There{' '}
              {isAre(transit.stationCount)} <strong>{stationCountLabel(transit)} station{transit.stationCount === 1 ? '' : 's'}</strong>{' '}
              within {radiusLabel(transit.radiusM ?? 800)}.
              {typeof transit.departuresPeakHour === 'number' ? (
                <> On a normal weekday, the nearest one has <strong>{transit.departuresPeakHour}{' '}
                departure{transit.departuresPeakHour === 1 ? '' : 's'} between 08:00 and 09:00</strong>.</>
              ) : typeof transit.departuresNextHour === 'number' && (
                <> The nearest one had <strong>{transit.departuresNextHour} departure{transit.departuresNextHour === 1 ? '' : 's'}</strong> in
                the hour after this report was made.</>
              )}
            </p>
            {nextDepartures.length > 0 && (
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-white">Next departures from {nearest.name} when this report was made:</p>
                <ul style={{ paddingLeft: '1rem', listStyleType: 'disc' }} className="flex flex-col gap-1">
                  {nextDepartures.map((d, i) => (
                    <li key={i}>
                      <strong className="text-white">{d.line}</strong> → {d.to} ·{' '}
                      <strong className="text-white">{formatDepartureTime(d.time)}</strong>
                      {d.delay ? <span> (+{d.delay} min)</span> : null}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p>
              Source: transport.opendata.ch / Swiss public transport.
            </p>
          </>
        )
      }

      if (transit?.available) return <p>No public transport station was found near this address.</p>

      // Fallback: OSM stop counts
      const count = metrics.transitCount
      const list = places?.transit ?? []
      if (count === undefined) return <p>{NA}</p>
      if (count === null) return <p>{AMENITIES_DOWN}</p>
      const radiusStr = radiusLabel(800)
      const nearest = list[0]
      const summary = !nearest ? (
        <p>There are no transit stops within {radiusStr}.</p>
      ) : (
        <p>
          The nearest stop is <strong>{nearest.name}</strong>
          {nearest.category ? ` (${nearest.category})` : ''}, <strong>{formatDistance(nearest.distanceKm)} away</strong>.{' '}
          There {isAre(count)} <strong>{count} transit stop{count === 1 ? '' : 's'}</strong> within {radiusStr}.
        </p>
      )
      const stopList = list.slice(0, 8)
      return (
        <>
          {summary}
          {stopList.length > 0 && (
            <p>
              Nearby stops: {stopList.map((s, i) => (
                <span key={i}>{s.name}{s.category ? ` — ${s.category}` : ''} ({formatDistance(s.distanceKm)}){i < stopList.length - 1 ? '; ' : ''}</span>
              ))}.
            </p>
          )}
        </>
      )
    }
    case 'green':
      return amenityDetail(places?.park?.[0] ?? null, metrics.parkCount, 'green space', 'green space', 'green spaces', radius, places?.park, 'Green spaces')
    case 'healthcare':
      return amenityDetail(places?.healthcare?.[0] ?? null, metrics.healthcareCount, 'healthcare facility', 'healthcare facility', 'healthcare facilities', radius, places?.healthcare, 'Healthcare facilities')
    case 'school':
      return amenityDetail(places?.school?.[0] ?? null, metrics.schoolCount, 'school', 'school', 'schools', radius, places?.school, 'Schools')
    case 'dining':
      return amenityDetail(places?.dining?.[0] ?? null, metrics.diningCount, 'dining option', 'dining option', 'dining options', radius, places?.dining, 'Dining options')
    case 'library':
      return amenityDetail(places?.library?.[0] ?? null, metrics.libraryCount, 'library', 'library', 'libraries', 1600, places?.library, 'Libraries')
    case 'bank':
      return amenityDetail(places?.bank?.[0] ?? null, metrics.bankCount, 'bank or ATM', 'bank/ATM', 'banks/ATMs', 800, places?.bank, 'Banks/ATMs')
    case 'worship':
      return amenityDetail(places?.worship?.[0] ?? null, metrics.worshipCount, 'place of worship', 'place of worship', 'places of worship', 1600, places?.worship, 'Places of worship')
    case 'parking':
      return amenityDetail(places?.parking?.[0] ?? null, metrics.parkingCount, 'parking option', 'parking option', 'parking options', 400, places?.parking, 'Parking options')
    case 'safety': {
      if (metrics.safetyScore == null) return <p>{metrics.safetyStatus === 'error' ? UNAVAILABLE : metrics.safetyStatus ? NO_DATA_HERE : NA}</p>
      const stateCtx = metrics.stateCrimeContext
      const hasIncidents = (metrics.crimeIncidents?.length ?? 0) > 0

      // Canton-level indicator (Swiss data): no address-level incident counts exist
      if (stateCtx?.available && stateCtx.rate !== null && !hasIncidents) {
        return (
          <>
            <p>
              This area has a safety score of <strong>{metrics.safetyScore}/100</strong>, derived from
              canton-level crime statistics: the <strong>{stateCtx.state}</strong> registered{' '}
              <strong>{stateCtx.rate} offences per 1,000 residents</strong>
              {stateCtx.year ? ` in ${stateCtx.year}` : ''} under the Swiss Criminal Code.
            </p>
            <p>
              <strong>Canton-level</strong>, Source: Swiss Federal Statistical Office (Police Crime
              Statistics). This is not address-specific — point-level crime data is not published
              for Switzerland.
            </p>
          </>
        )
      }

      const count = metrics.crimeIncidentCount ?? 0
      return (
        <>
          <p>
            This area has a safety score of <strong>{metrics.safetyScore}/100</strong>, based on{' '}
            <strong>{count} incident{count === 1 ? '' : 's'}</strong> in the past 12 months within 1km.
            {metrics.safetyNote ? ` ${metrics.safetyNote}` : ''}
          </p>
        </>
      )
    }
    case 'sunlight': {
      if (!metrics.sunlight?.available || metrics.sunlight.score === null) {
        return <p>{metrics.sunlight?.message ?? NO_DATA_HERE}</p>
      }
      return (
        <p>
          This building&apos;s roof receives an estimated <strong>{metrics.sunlight.hoursPerYear} hours</strong> of
          sunshine per year, giving it a sunlight score of <strong>{metrics.sunlight.score}/100</strong> based on
          Google&apos;s Solar API rooftop exposure modeling.
        </p>
      )
    }
    case 'noise': {
      if (!metrics.noise?.available || metrics.noise.score === null) {
        return <p>{metrics.noise?.message ?? NO_DATA_HERE}</p>
      }
      const noise = metrics.noise
      if (noise.source?.includes('sonBASE')) {
        return (
          <>
            {noise.db != null && (
              <p>
                Modeled road traffic noise at this address is <strong>{noise.db} dB during the day</strong>
                {noise.dbNight != null && <> and <strong>{noise.dbNight} dB at night</strong></>}, giving it a
                noise score of <strong>{noise.score}/100 ({noise.level})</strong>.
              </p>
            )}
            <p>
              Source: sonBASE noise database, Swiss Federal Office for the Environment (BAFU). Values are
              modeled, not measured on site.
            </p>
          </>
        )
      }
      const road = noise.nearestRoad
      return (
        <p>
          This is an <strong>estimate</strong>, not a direct noise measurement. Based on nearby roads in
          OpenStreetMap, this address has a noise score of <strong>{noise.score}/100 ({noise.level})</strong>.
          {road && (
            <> The nearest classified road is <strong>{road.name}</strong> ({road.classification}),{' '}
            {formatDistance(road.distanceKm)} away.</>
          )}
        </p>
      )
    }
    default:
      return undefined
  }
}

// ─── composite score ─────────────────────────────────────────────────────────
// The score itself is computed once in lib/metrics.ts and carried on the metrics
// object, so the headline here, the value persisted to saved_addresses, and the
// number shown in Compare and Areas are all the same figure.

function scoreLabel(score: number): string {
  if (score >= 80) return 'Excellent'
  if (score >= 65) return 'Good'
  if (score >= 50) return 'Fair'
  return 'Poor'
}

function scoreColor(score: number): string {
  if (score >= 80) return '#22c55e'
  if (score >= 65) return '#f59e0b'
  if (score >= 50) return ACCENT
  return '#ef4444'
}

function compositeSubtitle(metrics: AddressMetrics): string {
  const labeled: SummaryMetric[] = []
  const add = (score: number | undefined | null, label: string) => {
    if (score != null) labeled.push({ label, score })
  }

  add(metrics.aqiScore, 'air quality')
  add(metrics.walkabilityScore, 'walkability')
  add(metrics.safetyScore, 'safety')
  add(metrics.transitScore, 'transit access')
  add(metrics.groceryScore, 'grocery access')
  add(metrics.healthcareScore, 'healthcare')
  add(metrics.greenScore, 'green space')
  if (metrics.sunlight?.available) add(metrics.sunlight.score, 'sunlight')
  if (metrics.noise?.available && metrics.noise.score !== null) {
    labeled.push({ label: 'noise', score: metrics.noise.score, noiseLevel: metrics.noise.level })
  }

  if (labeled.length === 0) return 'Based on local data sources'

  const parts = bestAndWorst(labeled)
  // Say why the score is lower than the metrics suggest
  const hazard = hazardPenalty(metrics.risks?.hazards)
  const contamination = contaminationPenalty(metrics.risks?.contamination)
  if (hazard) parts.push(`−${hazard} natural hazard`)
  if (contamination) parts.push(`−${contamination} contaminated site`)
  const radon = radonPenalty(metrics.risks?.radon)
  if (radon) parts.push(`−${radon} radon (area)`)
  return parts.join(' · ')
}

// ─── Cost of living (Swiss city-tier estimate; Rentcast on US deployments) ───

interface RentEstimate {
  rent: number
  rentRangeLow: number
  rentRangeHigh: number
  city?: string
  distanceKm?: number
  outsideCoverage?: boolean
  estimated?: boolean
  subjectProperty?: { propertyType?: string; bedrooms?: number; bathrooms?: number }
}

function RentCostCard({ center }: { center: { lat: number; lng: number } }) {
  const [data, setData] = useState<RentEstimate | null>(null)
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')

  useEffect(() => {
    if (!center.lat && !center.lng) { setStatus('error'); return }
    fetch(`/api/rentcast?mode=estimate&lat=${center.lat}&lng=${center.lng}`)
      .then(r => r.json())
      .then((json: RentEstimate & { error?: string }) => {
        if (json.error || !json.rent) { setStatus('error'); return }
        setData(json)
        setStatus('ok')
      })
      .catch(() => setStatus('error'))
  }, [center.lat, center.lng])

  const prop = data?.subjectProperty

  return (
    <div
      className="rounded-xl border p-4 flex flex-col gap-3"
      style={{ backgroundColor: '#1a1a1a', borderColor: '#2a2a2a' }}
    >
      <div className="flex items-center justify-between">
        <span style={{ color: '#a0a0a0' }} className="text-xs font-medium uppercase tracking-wider flex items-center gap-1.5">
          <DollarSign size={14} />
          Cost of Living
        </span>
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ color: '#a0a0a0', backgroundColor: '#2a2a2a' }}>
          {data?.estimated ? 'Estimated' : 'Rent estimate'}
        </span>
      </div>

      {status === 'loading' && (
        <div className="flex flex-col gap-2 animate-pulse">
          <div className="h-8 w-28 rounded-lg" style={{ backgroundColor: '#2a2a2a' }} />
          <div className="h-3 w-40 rounded" style={{ backgroundColor: '#2a2a2a' }} />
        </div>
      )}

      {status === 'ok' && data?.outsideCoverage && (
        <>
          <div className="text-lg font-bold leading-snug" style={{ color: '#a0a0a0' }}>{NO_DATA_HERE}</div>
          <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed">
            Our rent estimates cover larger Swiss cities. The nearest is {data.city}, {data.distanceKm} km away.
          </p>
        </>
      )}

      {status === 'ok' && data && !data.outsideCoverage && (
        <>
          <div className="text-2xl font-bold text-white">
            CHF {data.rent.toLocaleString()}<span className="text-base font-normal" style={{ color: '#a0a0a0' }}>/mo</span>
          </div>
          <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed">
            Range: CHF {data.rentRangeLow.toLocaleString()} – {data.rentRangeHigh.toLocaleString()}/mo
            {prop?.propertyType && ` · ${prop.propertyType}`}
            {prop?.bedrooms != null && ` · ${prop.bedrooms}bd`}
            {prop?.bathrooms != null && `/${prop.bathrooms}ba`}
          </p>
          {data.estimated ? (
            <p style={{ color: '#a0a0a0' }} className="text-note -mb-1">
              Liveability&apos;s own area-level estimate{data.city ? ` (${data.city})` : ''}, not a figure for this address
            </p>
          ) : (
            <p style={{ color: '#a0a0a0' }} className="text-note flex items-center gap-1 -mb-1">
              Source: <a href="https://rentcast.io" target="_blank" rel="noopener noreferrer" className="underline hover:text-white transition-colors">Rentcast AVM</a>
            </p>
          )}
        </>
      )}

      {status === 'error' && (
        <p style={{ color: '#a0a0a0' }} className="text-sm">Cost of living data temporarily unavailable</p>
      )}
    </div>
  )
}

// ─── sub-components ──────────────────────────────────────────────────────────

function CompositeScoreBanner({ metrics, radonOn }: { metrics: AddressMetrics; radonOn: boolean }) {
  const score = metrics.overallScore
  const color = score === null ? '#a0a0a0' : scoreColor(score)
  const subtitle = compositeSubtitle(metrics)
  const notIncluded = notIncludedLine([...missingMetrics(metrics), ...missingRisks(metrics.risks, radonOn)])

  return (
    <div
      className="rounded-2xl p-5 flex items-center gap-5"
      style={{ backgroundColor: '#1a1a1a', border: `1px solid ${color}40` }}
    >
      <div className="flex flex-col items-center justify-center shrink-0 w-20">
        <div className="text-5xl font-black leading-none" style={{ color: textColor(color) }}>{score ?? '—'}</div>
        {score !== null && <div className="text-xs font-bold uppercase tracking-wide mt-1.5" style={{ color: textColor(color) }}>{scoreLabel(score)}</div>}
      </div>
      <div className="w-px self-stretch" style={{ backgroundColor: '#2a2a2a' }} />
      <div className="flex flex-col gap-1 min-w-0">
        <div className="text-white font-bold text-base leading-tight">Liveability Score</div>
        <div className="text-sm leading-snug" style={{ color: '#a0a0a0' }}>{score === null ? NOT_ENOUGH_DATA : subtitle}</div>
        {notIncluded && <div className="text-sm leading-snug" style={{ color: '#a0a0a0' }}>{notIncluded}</div>}
      </div>
    </div>
  )
}

// Card grids, sized for the report's left column (~55% of the page from 1024px)
// Folded sections (ReportLayout's group/section) use two columns: they show two
// or four cards. In two columns, an odd last card fills its row.
const METRIC_GRID = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 sm:group-data-[folded]/section:grid-cols-2 [&>:only-child]:col-span-full max-sm:[&>:last-child:nth-child(odd)]:col-span-full group-data-[folded]/section:[&>:last-child:nth-child(odd)]:col-span-full'
const RISK_GRID = 'grid grid-cols-2 gap-3 [&>:last-child:nth-child(odd)]:col-span-full'

// ─── report map layers ───────────────────────────────────────────────────────
// The layers the card modals already draw, from the same data, for the report
// map (components/report/layers.ts maps each card to one)

function amenityLayer(
  label: string,
  metricKey: MetricKey,
  list: NearestAmenity[] | undefined,
  searchRadius: number,
  metrics: AddressMetrics,
  /** The card's count, when the place list holds only the nearest few */
  total?: number | null,
): ReportMapLayer {
  const items = list ?? []
  const count = total != null && total > items.length ? `nearest ${items.length} of ${total}` : `${items.length}`
  const outside = items.length === 0 && metrics.nearestEssentials ? nearestFromEssentials(metricKey, metrics.nearestEssentials) : null
  return {
    label: items.length ? `${label} · ${count}` : `${label} · none within ${radiusLabel(searchRadius)}`,
    markers: items,
    radiusMeters: searchRadius,
    nearestOutside: outside ? { lat: outside.lat, lng: outside.lng, name: outside.name, distanceKm: outside.distanceKm } : undefined,
  }
}

function swissLayers(metrics: AddressMetrics, center: { lat: number; lng: number }, radonOn: boolean): ReportLayers {
  const places = metrics.places ?? EMPTY_PLACES
  const radius = metrics.radius ?? 800
  // A failed search has nothing to draw, and "none within" would be a claim
  const layers: ReportLayers = metrics.amenityStatus === 'error' ? {} : {
    parks: amenityLayer('Green spaces', 'green', places.park, radius, metrics, metrics.parkCount),
    walkability: amenityLayer('Walkable amenities', 'walkability', combinedWalkabilityPlaces(places).slice(0, 8), radius, metrics),
    parking: amenityLayer('Parking', 'parking', places.parking, FIXED_RADIUS.parking, metrics, metrics.parkingCount),
    grocery: amenityLayer('Grocery stores', 'grocery', places.grocery, radius, metrics, metrics.groceryCount),
    dining: amenityLayer('Dining & cafes', 'dining', places.dining, radius, metrics, metrics.diningCount),
    schools: amenityLayer('Schools', 'school', places.school, radius, metrics, metrics.schoolCount),
    healthcare: amenityLayer('Healthcare', 'healthcare', places.healthcare, radius, metrics, metrics.healthcareCount),
    libraries: amenityLayer('Libraries', 'library', places.library, FIXED_RADIUS.library, metrics, metrics.libraryCount),
    banks: amenityLayer('Banks / ATMs', 'bank', places.bank, FIXED_RADIUS.bank, metrics, metrics.bankCount),
    worship: amenityLayer('Places of worship', 'worship', places.worship, FIXED_RADIUS.worship, metrics, metrics.worshipCount),
  }

  // Stations have their own source; OpenStreetMap stops are the fallback
  if (metrics.transitCh?.available) {
    layers.transit = amenityLayer('Stations', 'transit', transitStationMarkers(metrics.transitCh) ?? [], 800, metrics, metrics.transitCh.stationCount)
  } else if (metrics.amenityStatus !== 'error') {
    layers.transit = amenityLayer('Transit stops', 'transit', places.transit, 800, metrics, metrics.transitCount)
  }

  const incidents = metrics.crimeIncidents ?? []
  if (incidents.length) layers.crime = { label: `Reported incidents · ${incidents.length}`, incidents }

  const ess = metrics.nearestEssentials
  if (ess) {
    const markers: NearestAmenity[] = ESSENTIAL_CATEGORIES.flatMap(cat => {
      const item = ess[cat.key]
      return item ? [{ name: item.name ?? cat.label, distanceKm: item.distanceKm, lat: item.lat, lng: item.lng, category: cat.label }] : []
    })
    if (markers.length) layers.essentials = { label: `Nearest essentials · ${markers.length}`, markers, labelled: true }
  }

  const risks = metrics.risks
  if (risks) {
    if (hazardHasMap(risks.hazards)) {
      layers.hazardZones = { label: `Hazard map · Canton of ${risks.hazards.cantonName ?? risks.hazards.canton}`, wmsOverlay: hazardOverlay(risks.hazards, center) }
    }
    const c = risks.contamination
    if (c.status === 'ok') {
      layers.contaminatedSites = {
        label: c.sites.length ? `Contaminated sites · ${c.sites.length}` : `Contaminated sites · none within ${c.radiusM} m`,
        markers: siteMarkers(c.sites),
        markersFromOsm: false,
        radiusMeters: c.radiusM,
      }
    }
    const r = risks.radon
    if (radonOn && r?.status === 'ok' && r.band && r.pixel?.length) {
      const band = RADON_BAND_INFO[r.band]
      layers.radonArea = {
        label: `Radon · 1 km map area (${band.label})`,
        areaPolygon: {
          positions: r.pixel,
          color: band.color,
          label: `1 km area of the radon map: ${r.probability}% probability of exceeding 300 Bq/m³ (class ${band.label})`,
        },
      }
    }
    Object.assign(layers, swissHazardLayers(risks, center))
  }
  return layers
}

// ─── summary ratings ─────────────────────────────────────────────────────────
// Exactly the cards that show a Good / Fair / Poor badge, with the score each
// card is given; cards without data (whose score falls back to 0) are left out

const SWISS_RATED_CARDS = ['safety', 'aqi', 'noise', 'sunlight', 'green', 'transit', 'walkability', 'parking', 'grocery', 'dining', 'school', 'healthcare', 'library', 'bank', 'worship']

function swissRatings(metrics: AddressMetrics): RatedCard[] {
  const out: RatedCard[] = []
  const add = (cardId: string, label: string, hasData: boolean, score: number | null | undefined) => {
    if (hasData && score != null) out.push({ cardId, label, poor: qualityLabel(score) === 'Poor' })
  }
  add('safety', 'Safety', metrics.safetyScore != null, metrics.safetyScore)
  add('worship', 'Places of Worship', metrics.worshipCount !== undefined, metrics.worshipScore)
  add('aqi', 'Air Quality', metrics.aqi != null, metrics.aqiScore)
  add('noise', 'Noise', !!metrics.noise?.available && metrics.noise.level !== null, metrics.noise?.score)
  add('sunlight', 'Sunlight', !!metrics.sunlight?.available && metrics.sunlight.hoursPerYear !== null, metrics.sunlight?.score)
  add('green', 'Green Space', metrics.parkCount !== undefined, metrics.greenScore)
  add('transit', 'Transit', metrics.transitCh?.available ? metrics.transitCh.stationCount !== undefined : metrics.transitCount !== undefined, metrics.transitScore)
  add('walkability', 'Walkability', metrics.walkabilityScore !== undefined, metrics.walkabilityScore)
  add('parking', 'Parking', metrics.parkingCount !== undefined, metrics.parkingScore)
  add('grocery', 'Grocery', metrics.groceryCount !== undefined, metrics.groceryScore)
  add('dining', 'Dining', metrics.diningCount !== undefined, metrics.diningScore)
  add('school', 'Schools', metrics.schoolCount !== undefined, metrics.schoolScore)
  add('healthcare', 'Healthcare', metrics.healthcareCount !== undefined, metrics.healthcareScore)
  add('library', 'Libraries', metrics.libraryCount !== undefined, metrics.libraryScore)
  add('bank', 'Banks / ATMs', metrics.bankCount !== undefined, metrics.bankScore)
  return out
}

/**
 * Cards the report must not fold away: rated Poor, without data or temporarily
 * unavailable (every other card with a badge, and the nearest essentials), and
 * polluted ground or radon that isn't clear.
 */
function swissPinned(metrics: AddressMetrics, rated: RatedCard[]): string[] {
  const ok = new Set(rated.filter(r => !r.poor).map(r => r.cardId))
  const out = SWISS_RATED_CARDS.filter(id => !ok.has(id))
  const { contamination, radon } = metrics.risks ?? {}
  if (contamination && (contamination.status !== 'ok' || contamination.sites.length > 0)) out.push('contamination')
  if (metrics.nearestEssentials?.status === 'error') out.push('essentials')
  if (radon && (radon.status !== 'ok' || radon.band !== 'very_low')) out.push('radon')
  return out
}

// ─── "Try again" ─────────────────────────────────────────────────────────────
// How each single-source card is reloaded: the change to make to the report.
// The amenity cards, the essentials and the risks have their own (reload below).

type SourceUpdate = (current: AddressMetrics) => AddressMetrics
type SourceLoader = (lat: number, lng: number) => Promise<SourceUpdate | 'limited' | null>

function loader<T extends object>(load: (lat: number, lng: number) => Promise<T | 'limited' | null>, apply: (m: AddressMetrics, result: T) => AddressMetrics): SourceLoader {
  return async (lat, lng) => {
    const result = await load(lat, lng)
    if (result === null) return null
    if (result === 'limited') return 'limited'
    return m => apply(m, result as T)
  }
}

const SOURCE_LOADERS: Record<string, SourceLoader | undefined> = {
  air: loader(loadAQI, (m, r) => withSources(m, airFields(r))),
  safety: loader(loadCrimeScore, (m, r) => withSources(m, safetyFields(r))),
  noise: loader(loadNoise, (m, r) => withSources(m, { noise: r })),
  sunlight: loader(loadSunlight, (m, r) => withSources(m, { sunlight: r })),
  transit: loader(loadTransitCh, withTransit),
}

// ─── main component ──────────────────────────────────────────────────────────

export default function AddressResults({ metrics, onUpdate, radiusControl }: AddressResultsProps) {
  const radius = metrics.radius ?? 800
  const places = metrics.places ?? EMPTY_PLACES
  const location = metrics.location ?? { lat: 0, lng: 0, formattedAddress: metrics.address ?? '' }
  const { lat, lng } = location
  const center = useMemo(() => ({ lat, lng }), [lat, lng])
  // Flag checked here too: radon saved while the feature was on stays hidden when it's off
  const { radon: radonOn } = useFeatureFlags()
  const risks = metrics.risks
  // Every OpenStreetMap amenity card shares one search, and one "Try again"
  const amenitiesDown = metrics.amenityStatus === 'error' && 'amenities'

  const layers = useMemo(() => swissLayers(metrics, center, radonOn), [metrics, center, radonOn])
  const rated = useMemo(() => swissRatings(metrics), [metrics])
  const pinned = useMemo(() => swissPinned(metrics, rated), [metrics, rated])

  const sections: ReportSection[] = [
    {
      id: 'safety',
      content: (
        <StaggerGrid className={METRIC_GRID}>
          <MapCard key="safety" id="safety">
            <MetricCard
              label="Safety / Crime"
              value={(metrics.crimeIncidents?.length ?? 0) > 0
                ? fmtCount(metrics.crimeIncidentCount, 'incident')
                : fmtScore(metrics.safetyScore)}
              unavailable={metrics.safetyStatus === 'error' && 'safety'}
              noData={metrics.safetyStatus && NO_DATA_HERE}
              score={metrics.safetyScore ?? 0}
              description={metrics.safetyNote || ((metrics.crimeTopTypes ?? []).length ? `Top: ${(metrics.crimeTopTypes ?? []).join(', ')}` : 'Crime figures are published per Swiss canton')}
              source="Swiss Federal Statistical Office (Police Crime Statistics)"
              metricKey="safety"
              center={center}
              crimeIncidents={metrics.crimeIncidents}
              detail={buildDetail('safety', metrics)}
              comparison={buildComparison('safety', metrics)}
            />
          </MapCard>
        </StaggerGrid>
      ),
    },
    {
      // No `primary`: the rent card fetches its own data, so only the card itself
      // knows when it's unavailable, and unavailable cards are never folded away
      id: 'cost',
      content: (
        <>
          {/* Monthly Budget: household inputs live in HouseholdContext, never in metrics */}
          <StaggerItem><MapCard id="budget"><MonthlyBudgetCard metrics={metrics} /></MapCard></StaggerItem>
          <StaggerItem><MapCard id="rent"><RentCostCard center={center} /></MapCard></StaggerItem>
        </>
      ),
    },
    // No `primary`: hazards are never folded away.
    // Risks: address searches only — area results and older saved addresses have none
    ...(risks ? [{
      id: 'hazards' as const,
      content: (
        <StaggerGrid className={RISK_GRID}>
          <MapCard key="hazards" id="hazards"><HazardCard h={risks.hazards} center={center} /></MapCard>
          {/* Surface runoff, hail, earthquake, windstorm: federal maps, shown but never scored */}
          {swissHazardCards(risks, center).filter(el => !!el).map(el => (
            <MapCard key={String(el.key)} id={String(el.key)}>{el}</MapCard>
          ))}
        </StaggerGrid>
      ),
    }] : []),
    {
      id: 'environment',
      primary: ['aqi', 'noise'],
      content: (
        <>
          <StaggerGrid className={METRIC_GRID}>
            <MapCard key="aqi" id="aqi">
              <MetricCard
                label="Air Quality (AQI)"
                value={metrics.aqi == null ? null : `${metrics.aqi}`}
                unavailable={metrics.aqiStatus === 'error' && 'air'}
                noData={metrics.aqiStatus && NO_DATA_HERE}
                score={metrics.aqiScore ?? 0}
                description={metrics.aqiCategory ?? undefined}
                source={metrics.aqiSource ?? 'Open-Meteo Air Quality API'}
                metricKey="aqi"
                center={center}
                category={metrics.aqiCategory ?? undefined}
                detail={buildDetail('aqi', metrics)}
                comparison={buildComparison('aqi', metrics)}
              />
            </MapCard>
            <MapCard key="noise" id="noise">
              <MetricCard
                label="Noise"
                value={metrics.noise?.available ? metrics.noise.level : null}
                unavailable={metrics.noise?.status === 'error' && 'noise'}
                noData={metrics.noise?.status && NO_DATA_HERE}
                score={metrics.noise?.score ?? 0}
                description={!metrics.noise?.available
                  ? (metrics.noise?.status === 'no_data' ? metrics.noise.message : 'Road traffic noise')
                  : metrics.noise.db != null ? `Road traffic, modeled ${metrics.noise.db} dB (day)` : 'Based on nearby roads (estimated)'}
                source={metrics.noise?.available && metrics.noise.db == null
                  ? 'OpenStreetMap road proximity (estimated)'
                  : 'Swiss Federal Office for the Environment (sonBASE)'}
                metricKey="noise"
                icon={Volume2}
                detail={buildDetail('noise', metrics)}
              />
            </MapCard>
            <MapCard key="sunlight" id="sunlight">
              <MetricCard
                label="Sunlight"
                value={metrics.sunlight?.available && metrics.sunlight.hoursPerYear !== null ? `${metrics.sunlight.hoursPerYear} hrs/yr` : null}
                unavailable={metrics.sunlight?.status === 'error' && 'sunlight'}
                noData={metrics.sunlight?.status && 'No data for this building'}
                score={metrics.sunlight?.score ?? 0}
                description="Estimated annual rooftop sunshine"
                source="Google Solar API"
                metricKey="sunlight"
                icon={Sun}
                detail={buildDetail('sunlight', metrics)}
              />
            </MapCard>
            <MapCard key="green" id="green">
              <MetricCard
                label="Green Space"
                value={fmtCount(metrics.parkCount, 'green space')}
                score={metrics.greenScore ?? 0}
                description={`Parks, gardens and recreation grounds within ${radius}m`}
                extra={nearestLabel(metrics.nearestPark) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestPark)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="green"
                unavailable={amenitiesDown}
                icon={Leaf}
                places={places?.park}
                center={center}
                searchRadius={radius}
                detail={buildDetail('green', metrics)}
                comparison={buildComparison('green', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
          </StaggerGrid>
          {risks && (
            <StaggerGrid className={RISK_GRID}>
              <MapCard key="contamination" id="contamination"><ContaminationCard c={risks.contamination} center={center} /></MapCard>
              {radonOn && risks.radon && <MapCard key="radon" id="radon"><RadonCard r={risks.radon} center={center} /></MapCard>}
            </StaggerGrid>
          )}
        </>
      ),
    },
    {
      id: 'daily',
      primary: ['transit', 'walkability', 'grocery', 'school'],
      content: (
        <>
          {radiusControl && <StaggerItem>{radiusControl}</StaggerItem>}
          <StaggerGrid className={METRIC_GRID}>
            <MapCard key="transit" id="transit">
              <MetricCard
                label="Transit Access"
                value={metrics.transitCh?.available
                  ? `${stationCountLabel(metrics.transitCh)} station${metrics.transitCh.stationCount === 1 ? '' : 's'}`
                  : fmtCount(metrics.transitCount, 'stop')}
                score={metrics.transitScore ?? 0}
                description={metrics.transitCh?.available && metrics.transitCh.nearest
                  ? `Nearest: ${metrics.transitCh.nearest.name} — ${formatStationDistance(metrics.transitCh.nearest.distanceM)}`
                  : metrics.transitCh?.available ? 'None found nearby' : 'Bus stops & stations, always within 800m'}
                source={metrics.transitCh?.available
                  ? 'transport.opendata.ch / Swiss public transport'
                  : 'OpenStreetMap (Overpass)'}
                metricKey="transit"
                unavailable={!metrics.transitCh?.available && metrics.amenityStatus === 'error' && 'transit'}
                places={metrics.transitCh?.available ? transitStationMarkers(metrics.transitCh) ?? [] : places?.transit}
                center={center}
                searchRadius={800}
                detail={buildDetail('transit', metrics)}
                comparison={buildComparison('transit', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="walkability" id="walkability">
              <MetricCard
                label="Walkability"
                value={fmtScore(metrics.walkabilityScore)}
                score={metrics.walkabilityScore ?? 0}
                description="Based on nearby amenities"
                source="OpenStreetMap (Overpass)"
                metricKey="walkability"
                unavailable={amenitiesDown}
                center={center}
                places={combinedWalkabilityPlaces(places).slice(0, 8)}
                searchRadius={radius}
                detail={buildDetail('walkability', metrics)}
                comparison={buildComparison('walkability', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="grocery" id="grocery">
              <MetricCard
                label="Grocery Access"
                value={fmtCount(metrics.groceryCount, 'store')}
                score={metrics.groceryScore ?? 0}
                description={`Within ${radius}m`}
                extra={nearestLabel(metrics.nearestGrocery) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestGrocery)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="grocery"
                unavailable={amenitiesDown}
                places={places?.grocery}
                center={center}
                searchRadius={radius}
                detail={buildDetail('grocery', metrics)}
                comparison={buildComparison('grocery', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="school" id="school">
              <MetricCard
                label="Schools Nearby"
                value={fmtCount(metrics.schoolCount, 'school')}
                score={metrics.schoolScore ?? 0}
                description={`Within ${radius}m`}
                extra={nearestLabel(metrics.nearestSchool) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestSchool)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="school"
                unavailable={amenitiesDown}
                places={places?.school}
                center={center}
                searchRadius={radius}
                detail={buildDetail('school', metrics)}
                comparison={buildComparison('school', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="dining" id="dining">
              <MetricCard
                label="Dining & Cafes"
                value={fmtCount(metrics.diningCount, 'spot')}
                score={metrics.diningScore ?? 0}
                description={`Restaurants & cafes within ${radius}m`}
                extra={nearestLabel(metrics.nearestDining) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestDining)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="dining"
                unavailable={amenitiesDown}
                places={places?.dining}
                center={center}
                searchRadius={radius}
                detail={buildDetail('dining', metrics)}
                comparison={buildComparison('dining', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="healthcare" id="healthcare">
              <MetricCard
                label="Healthcare Access"
                value={fmtCount(metrics.healthcareCount, 'facility', 'facilities')}
                score={metrics.healthcareScore ?? 0}
                description={`Hospitals, clinics, doctors & pharmacies within ${radius}m`}
                extra={nearestLabel(metrics.nearestHealthcare) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestHealthcare)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="healthcare"
                unavailable={amenitiesDown}
                places={places?.healthcare}
                center={center}
                searchRadius={radius}
                detail={buildDetail('healthcare', metrics)}
                comparison={buildComparison('healthcare', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="parking" id="parking">
              <MetricCard
                label="Parking"
                value={fmtCount(metrics.parkingCount, 'found', 'found')}
                score={metrics.parkingScore ?? 0}
                description="Always within 400m"
                extra={nearestLabel(metrics.nearestParking) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestParking)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="parking"
                unavailable={amenitiesDown}
                places={places?.parking}
                center={center}
                searchRadius={FIXED_RADIUS.parking}
                detail={buildDetail('parking', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="library" id="library">
              <MetricCard
                label="Libraries"
                value={fmtCount(metrics.libraryCount, 'library', 'libraries')}
                score={metrics.libraryScore ?? 0}
                description="Always within 1.6km"
                extra={nearestLabel(metrics.nearestLibrary) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestLibrary)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="library"
                unavailable={amenitiesDown}
                places={places?.library}
                center={center}
                searchRadius={FIXED_RADIUS.library}
                detail={buildDetail('library', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="bank" id="bank">
              <MetricCard
                label="Banks / ATMs"
                value={fmtCount(metrics.bankCount, 'found', 'found')}
                score={metrics.bankScore ?? 0}
                description="Always within 800m"
                extra={nearestLabel(metrics.nearestBank) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestBank)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="bank"
                unavailable={amenitiesDown}
                places={places?.bank}
                center={center}
                searchRadius={FIXED_RADIUS.bank}
                detail={buildDetail('bank', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
            <MapCard key="worship" id="worship">
              <MetricCard
                label="Places of Worship"
                value={fmtCount(metrics.worshipCount, 'found', 'found')}
                score={metrics.worshipScore ?? 0}
                description="Always within 1.6km"
                extra={nearestLabel(metrics.nearestWorship) && (
                  <p style={{ color: '#a0a0a0' }} className="text-sm">{nearestLabel(metrics.nearestWorship)}</p>
                )}
                source="OpenStreetMap (Overpass)"
                metricKey="worship"
                unavailable={amenitiesDown}
                places={places?.worship}
                center={center}
                searchRadius={FIXED_RADIUS.worship}
                detail={buildDetail('worship', metrics)}
                nearestEssentials={metrics.nearestEssentials}
              />
            </MapCard>
          </StaggerGrid>
          {metrics.nearestEssentials && (
            <StaggerItem>
              <MapCard id="essentials">
                <NearestEssentials data={metrics.nearestEssentials} center={center} />
              </MapCard>
            </StaggerItem>
          )}
        </>
      ),
    },
  ]

  const reload = useCallback(async (source: string): Promise<RetryOutcome> => {
    // Another address may have been opened while this one was loading
    const sameAddress = (m: AddressMetrics) => m.location?.lat === lat && m.location?.lng === lng
    if (source === 'amenities') {
      const amenity = await loadAmenityScores(lat, lng, radius)
      if (amenity === 'limited') return 'limited'
      if (!amenity) return 'failed'
      // Nor should an answer for the previous radius replace the current one
      onUpdate?.(current => (sameAddress(current) && (current.radius ?? 800) === radius ? withAmenities(current, amenity) : current))
      return 'ok'
    }
    if (source === 'nearest') {
      const nearest = await loadNearestEssentials(lat, lng)
      if (nearest === 'limited') return 'limited'
      if (!nearest) return 'failed'
      onUpdate?.(current => (sameAddress(current) ? { ...current, nearestEssentials: nearest } : current))
      return 'ok'
    }
    const load = SOURCE_LOADERS[source]
    if (load) {
      const update = await load(lat, lng)
      if (update === 'limited') return 'limited'
      if (!update) return 'failed'
      onUpdate?.(current => (sameAddress(current) ? update(current) : current))
      return 'ok'
    }
    const patch = await refetchRisk(source as RiskSource, lat, lng)
    if (patch === 'limited') return 'limited'
    if (!patch) return 'failed'
    onUpdate?.(current => (sameAddress(current) ? withRisks(current, patch) : current))
    return 'ok'
  }, [lat, lng, radius, onUpdate])

  const report = (
    // Cards fade in one after another (components/motion/Stagger)
    <StaggerScope>
      <ReportLayout
        top={<StaggerItem><CompositeScoreBanner metrics={metrics} radonOn={radonOn} /></StaggerItem>}
        rated={rated}
        pinned={pinned}
        sections={sections}
        center={center}
        basemap="ch"
        layers={layers}
      />
    </StaggerScope>
  )

  return onUpdate ? <RetryProvider reload={reload}>{report}</RetryProvider> : report
}
