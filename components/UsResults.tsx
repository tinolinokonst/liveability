"use client"

import { useMemo, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import MetricInfoModal from './MetricInfoModal'
import { qualityLabel } from './MetricCard'
import { UsMonthlyBudgetCard } from './UsBudget'
import { CommunityCard, MobilityCard, RentCard, SafetyCard } from './UsCommunityCards'
import { BroadbandCard, FoodCard, HealthCard, markersOf, SchoolsCard, TransitCard, WalkabilityCard } from './UsDailyLifeCards'
import {
  AirQualityCard,
  airMonitorMarkers,
  CardSkeleton,
  EpaSitesCard,
  epaMarkers,
  FloodCard,
  NEUTRAL,
  NoiseCard,
  NriCard,
  SunlightCard,
  WeatherCard,
  WildfireCard,
} from './UsMetricCards'
import UsDataCentersCard, { dataCenterMarkers } from './UsDataCentersCard'
import { useUsResults, type UsResults as UsData } from './useUsResults'
import { RetryProvider } from './RetrySource'
import { StaggerGrid, StaggerItem, StaggerScope } from './motion'
import ReportLayout, { type ReportSection } from './report/ReportLayout'
import { MapCard } from './report/ReportContext'
import type { RatedCard, ReportLayers, ReportMapLayer } from './report/layers'
import { computeUsScore, type UsScore } from '@/lib/usScore'
import { bestAndWorst, NOT_ENOUGH_DATA, notIncludedLine, type SummaryMetric } from '@/lib/scoreSummary'
import { noiseLevel } from '@/lib/usMetrics'
import type { GeoLocation, NearestAmenity, UsNearby, UsPlace } from '@/lib/types'
import { ACCENT, POOR_TEXT, textColor } from '@/lib/colors'

// Same bands and colours as the Swiss Liveability Score (AddressResults)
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

function subtitle(s: UsScore): string {
  const scored = s.parts.flatMap<SummaryMetric>(p => p.score === null ? [] : [{
    label: p.label.toLowerCase(),
    score: p.score,
    noiseLevel: p.key === 'noise' ? noiseLevel(p.score) : null,
  }])
  if (!scored.length) return 'Based on public data sources'
  const parts = bestAndWorst(scored)
  for (const p of s.penalties) parts.push(`−${p.points} ${p.label}`)
  return parts.join(' · ')
}

function ScoreBanner({ s }: { s: UsScore }) {
  const [open, setOpen] = useState(false)
  const notIncluded = s.ready ? notIncludedLine(s.notIncluded) : null
  if (!s.ready || s.score === null) {
    return (
      <div className={`rounded-2xl p-5 flex items-center gap-5 ${s.ready ? '' : 'animate-pulse'}`} style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
        {s.ready
          ? <div className="text-5xl font-black leading-none w-20 text-center shrink-0" style={{ color: '#a0a0a0' }}>—</div>
          : <div className="h-12 w-16 rounded" style={{ backgroundColor: '#2a2a2a' }} />}
        <div className="flex flex-col gap-2">
          <div className="text-white font-bold text-base leading-tight">Liveability Score</div>
          <div className="text-sm" style={{ color: '#a0a0a0' }}>
            {s.ready ? NOT_ENOUGH_DATA : 'Calculating from each source as it answers…'}
          </div>
          {notIncluded && <div className="text-sm leading-snug" style={{ color: '#a0a0a0' }}>{notIncluded}</div>}
        </div>
      </div>
    )
  }
  const color = scoreColor(s.score)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-2xl p-5 flex items-center gap-5 text-left transition-colors hover:border-accent"
        style={{ backgroundColor: '#1a1a1a', border: `1px solid ${color}40` }}
      >
        <div className="flex flex-col items-center justify-center shrink-0 w-20">
          <div className="text-5xl font-black leading-none" style={{ color: textColor(color) }}>{s.score}</div>
          <div className="text-xs font-bold uppercase tracking-wide mt-1.5" style={{ color: textColor(color) }}>{scoreLabel(s.score)}</div>
        </div>
        <div className="w-px self-stretch" style={{ backgroundColor: '#2a2a2a' }} />
        <div className="flex flex-col gap-1 min-w-0">
          <div className="text-white font-bold text-base leading-tight">Liveability Score</div>
          <div className="text-sm leading-snug" style={{ color: '#a0a0a0' }}>{subtitle(s)}</div>
          {notIncluded && <div className="text-sm leading-snug" style={{ color: '#a0a0a0' }}>{notIncluded}</div>}
        </div>
      </button>
      {open && (
        <MetricInfoModal
          metricKey="usScore"
          value={`${s.score} / 100`}
          detail={
            <>
              <p>
                <strong className="text-white">A weighted average of the scored cards below</strong>, minus penalties for
                risks found at this address. Metrics without data drop out and the rest are re-weighted.
              </p>
              <ul className="flex flex-col gap-1.5">
                {s.parts.map(p => (
                  <li key={p.key} className="flex items-baseline justify-between gap-3">
                    <span>{p.label} <span className="text-note" style={{ color: NEUTRAL }}>· weight {Math.round(p.weight * 100)}</span></span>
                    <span className="text-note font-semibold" style={{ color: p.score === null ? NEUTRAL : 'white' }}>{p.score === null ? 'not included' : `${p.score}/100`}</span>
                  </li>
                ))}
                {s.penalties.map(p => (
                  <li key={p.label} className="flex items-baseline justify-between gap-3">
                    <span>{p.label}</span>
                    <span className="text-note font-semibold" style={{ color: POOR_TEXT }}>−{p.points}</span>
                  </li>
                ))}
              </ul>
              {notIncluded && <p className="text-sm">{notIncluded}.</p>}
              <p className="text-note">
                Same method and weights as the Swiss score. Green space, healthcare and dining, which the Swiss score also
                counts, aren&apos;t measured for US addresses yet, so their weight is shared out among the rest.
              </p>
            </>
          }
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

// Card grids, sized for the report's left column (~55% of the page from 1024px)
// Folded sections (ReportLayout's group/section) use two columns at every width,
// phones included, and an odd last card fills its row.
const GRID = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 group-data-[folded]/section:grid-cols-2 [&>:only-child]:col-span-full group-data-[folded]/section:[&>:last-child:nth-child(odd)]:col-span-full'
const MILE_M = 1609.344

type Center = { lat: number; lng: number }

// ─── report map layers ───────────────────────────────────────────────────────
// The same markers the card modals draw, for the report map (components/report/layers.ts)

function nearbyLayer(label: string, nearby: UsNearby, fromOsm: boolean): ReportMapLayer {
  const outside = nearby.nearestOutside
  return {
    label: nearby.places.length
      ? `${label} · ${nearby.places.length < nearby.count ? `nearest ${nearby.places.length} of ${nearby.count}` : nearby.count}`
      : `${label} · none within ${Math.round(nearby.radiusKm / 1.609344 * 10) / 10} mi`,
    markers: markersOf(nearby.places),
    markersFromOsm: fromOsm,
    radiusMeters: nearby.radiusKm * 1000,
    nearestOutside: outside ? { lat: outside.lat, lng: outside.lng, name: outside.name ?? outside.kind, distanceKm: outside.distanceKm } : undefined,
  }
}

function usLayers(d: Partial<UsData>): ReportLayers {
  const layers: ReportLayers = {}
  if (d.air?.status === 'ok') {
    const markers = airMonitorMarkers(d.air)
    if (markers.length) layers.airMonitors = { label: `Air monitors · ${markers.length}`, markers, markersFromOsm: false }
  }
  if (d.transit?.status === 'ok' && d.transit.stops && d.transit.score !== null) layers.transit = nearbyLayer('Transit stops', d.transit.stops, true)
  if (d.schools?.status === 'ok' && d.schools.schools) layers.schools = nearbyLayer('Schools', d.schools.schools, false)
  if (d.food?.grocery) layers.food = nearbyLayer('Grocery stores', d.food.grocery, true)
  const epa = d.risks?.epa
  if (epa?.status === 'ok') {
    layers.epaSites = {
      label: epa.sites.length ? `EPA-listed sites · ${epa.sites.length}` : `EPA-listed sites · none within ${epa.radiusMiles} mi`,
      markers: epaMarkers(epa),
      markersFromOsm: false,
      radiusMeters: epa.radiusMiles * MILE_M,
    }
  }
  const dc = d.dataCenters
  if (dc?.status === 'ok') {
    layers.dataCenters = {
      label: `Data centers · ${dc.facilities.length} within ${dc.radiusMiles} mi`,
      markers: dataCenterMarkers(dc),
      markersFromOsm: dc.facilities.some(f => f.sources.some(s => s.source === 'pnnl')),
      radiusMeters: dc.radiusMiles * MILE_M,
      fitRadiusMeters: dc.radiusMiles * MILE_M,
    }
  }
  const essentials = nearestEssentials(d)
  if (essentials.length) layers.essentials = { label: `Nearest essentials · ${essentials.length}`, markers: essentials, labelled: true }
  return layers
}

/** The nearest stop, station, school and grocery store among the places the cards already list */
function nearestEssentials(d: Partial<UsData>): NearestAmenity[] {
  const nearest = (category: string, nearby: UsNearby | null | undefined, only: (p: UsPlace) => boolean = () => true): NearestAmenity[] => {
    const places = [...(nearby?.places ?? []), ...(nearby?.nearestOutside ? [nearby.nearestOutside] : [])].filter(only)
    if (!places.length) return []
    const p = places.reduce((a, b) => (b.distanceKm < a.distanceKm ? b : a))
    return [{ name: p.name ?? p.kind, distanceKm: p.distanceKm, lat: p.lat, lng: p.lng, category }]
  }
  return [
    ...nearest('Station', d.transit?.stops, p => STATION_KINDS.has(p.kind)),
    ...nearest('Bus stop', d.transit?.stops, p => p.kind === 'Bus stop'),
    ...nearest('Grocery', d.food?.grocery),
    ...nearest('School', d.schools?.schools),
  ]
}

/** As named by lib/usDailyLifeSources.ts */
const STATION_KINDS = new Set(['Subway station', 'Rail station', 'Tram / light rail stop'])

// ─── summary ratings ─────────────────────────────────────────────────────────
// The six US cards that show a Good / Fair / Poor badge, each only when it has
// data (otherwise the card says "unavailable" and carries no rating). Null
// until all six sources have answered, so the count doesn't change under you.

function usRatings(d: Partial<UsData>): RatedCard[] | null {
  if (!d.air || !d.noise || !d.sunlight || !d.walk || !d.transit || !d.safety) return null
  return ratedSoFar(d)
}

function ratedSoFar(d: Partial<UsData>): RatedCard[] {
  const out: RatedCard[] = []
  const add = (cardId: string, label: string, ok: boolean, score: number | null | undefined) => {
    if (ok && score != null) out.push({ cardId, label, poor: qualityLabel(score) === 'Poor' })
  }
  add('safety', 'Safety', d.safety?.status === 'ok' && !!d.safety.rates && !!d.safety.agency, d.safety?.score)
  add('usAqi', 'Air Quality', d.air?.status === 'ok' && d.air.aqi !== null && d.air.category !== null, d.air?.score)
  add('noise', 'Noise', d.noise?.status === 'ok' && !!d.noise.band, d.noise?.score)
  add('sunlight', 'Sunlight', d.sunlight?.status === 'ok' && d.sunlight.ghi !== null, d.sunlight?.score)
  add('walkability', 'Walkability', d.walk?.status === 'ok' && d.walk.index !== null && !!d.walk.ranks, d.walk?.score)
  add('transit', 'Transit', d.transit?.status === 'ok' && !!d.transit.stops, d.transit?.score)
  return out
}

/**
 * Cards the report must not fold away: rated Poor, unavailable, or reporting a
 * hazard (an active weather alert, an EPA-listed site). Each source counts once
 * it has answered; a card still loading waits in the fold.
 */
function usPinned(d: Partial<UsData>): string[] {
  const rated = ratedSoFar(d)
  const out = rated.filter(r => r.poor).map(r => r.cardId)
  const ok = new Set(rated.map(r => r.cardId))
  const pin = (cardId: string, when: unknown) => { if (when) out.push(cardId) }
  pin('safety', d.safety && !ok.has('safety'))
  pin('usAqi', d.air && !ok.has('usAqi'))
  pin('noise', d.noise && !ok.has('noise'))
  pin('sunlight', d.sunlight && !ok.has('sunlight'))
  pin('walkability', d.walk && !ok.has('walkability'))
  pin('transit', d.transit && !ok.has('transit'))
  pin('community', d.community && (d.community.status !== 'ok' || !d.community.tract))
  pin('mobility', d.community && (d.community.mobilityStatus !== 'ok' || !d.community.mobility))
  pin('weather', d.weather && (d.weather.alertsStatus === 'error' || d.weather.heatStatus === 'error' || d.weather.alerts.length > 0))
  pin('epaSites', d.risks && (d.risks.epa.status !== 'ok' || d.risks.epa.sites.length > 0))
  pin('dataCenters', d.dataCenters && d.dataCenters.status !== 'ok')
  pin('school', d.schools && (d.schools.status !== 'ok' || !d.schools.schools))
  pin('food', d.food && (d.food.groceryStatus !== 'ok' || d.food.usdaStatus !== 'ok'))
  pin('broadband', d.broadband && (d.broadband.status !== 'ok' || !d.broadband.figures))
  pin('health', d.health && (d.health.placesStatus !== 'ok' || d.health.sviStatus !== 'ok'))
  pin('rent', d.rent && (d.rent.status !== 'ok' || !d.rent.byBedrooms))
  return out
}

/** Everything for a US address: score, budget, then each section as its sources answer */
export default function UsResults({ location }: { location: GeoLocation }) {
  const { data: d, reload } = useUsResults(location)
  const score = computeUsScore(d)
  const { lat, lng } = location
  const center = useMemo<Center>(() => ({ lat, lng }), [lat, lng])
  const layers = useMemo(() => usLayers(d), [d])
  const rated = useMemo(() => usRatings(d), [d])
  const pinned = useMemo(() => usPinned(d), [d])
  const risks = d.risks

  const card = (id: string, ready: unknown, el: () => React.ReactNode) => (
    <MapCard key={id} id={id}>{ready ? el() : <CardSkeleton />}</MapCard>
  )

  const sections: ReportSection[] = [
    {
      id: 'safety',
      primary: ['safety'],
      content: (
        <StaggerGrid className={GRID}>
          {card('safety', d.safety, () => <SafetyCard s={d.safety!} />)}
          {card('community', d.community, () => <CommunityCard c={d.community!} />)}
          {card('mobility', d.community, () => <MobilityCard c={d.community!} />)}
        </StaggerGrid>
      ),
    },
    {
      id: 'cost',
      primary: ['budget'],
      content: (
        <>
          <StaggerItem><MapCard id="budget"><UsMonthlyBudgetCard lat={location.lat} lng={location.lng} /></MapCard></StaggerItem>
          <StaggerGrid className={GRID}>
            {card('rent', d.rent, () => <RentCard r={d.rent!} />)}
          </StaggerGrid>
        </>
      ),
    },
    // No `primary`: hazards are never folded away
    {
      id: 'hazards',
      content: (
        <StaggerGrid className={GRID}>
          {card('flood', risks, () => <FloodCard f={risks!.flood} address={location.formattedAddress} />)}
          {card('nri', risks, () => <NriCard n={risks!.nri} />)}
          {card('wildfire', risks, () => <WildfireCard w={risks!.wildfire} countyName={risks!.nri.county?.name ?? null} />)}
        </StaggerGrid>
      ),
    },
    {
      id: 'environment',
      primary: ['usAqi', 'noise'],
      content: (
        <StaggerGrid className={GRID}>
          {card('usAqi', d.air, () => <AirQualityCard a={d.air!} center={center} />)}
          {card('noise', d.noise, () => <NoiseCard n={d.noise!} />)}
          {card('weather', d.weather, () => <WeatherCard w={d.weather!} />)}
          {card('sunlight', d.sunlight, () => <SunlightCard s={d.sunlight!} />)}
          {card('epaSites', risks, () => <EpaSitesCard e={risks!.epa} center={center} />)}
          {card('dataCenters', d.dataCenters, () => <UsDataCentersCard d={d.dataCenters!} center={center} />)}
        </StaggerGrid>
      ),
    },
    {
      id: 'daily',
      primary: ['walkability', 'transit', 'school', 'food'],
      content: (
        <StaggerGrid className={GRID}>
          {card('walkability', d.walk, () => <WalkabilityCard w={d.walk!} />)}
          {card('transit', d.transit, () => <TransitCard t={d.transit!} center={center} />)}
          {card('school', d.schools, () => <SchoolsCard r={d.schools!} center={center} />)}
          {card('food', d.food, () => <FoodCard f={d.food!} center={center} />)}
          {card('broadband', d.broadband, () => <BroadbandCard b={d.broadband!} />)}
          {card('health', d.health, () => <HealthCard h={d.health!} />)}
        </StaggerGrid>
      ),
    },
  ]

  return (
    <RetryProvider reload={reload}>
    {/* Cards fade in one after another (components/motion/Stagger) */}
    <StaggerScope>
      <ReportLayout
        top={<StaggerItem><ScoreBanner s={score} /></StaggerItem>}
        rated={rated}
        pinned={pinned}
        sections={sections}
        footer={
          <p className="text-note flex gap-1.5" style={{ color: NEUTRAL }}>
            <TriangleAlert size={12} className="shrink-0 mt-0.5" />
            <span>Each card comes from its own public source and says so; nothing is estimated where a source has no data.</span>
          </p>
        }
        center={center}
        basemap="us"
        layers={layers}
      />
    </StaggerScope>
    </RetryProvider>
  )
}
