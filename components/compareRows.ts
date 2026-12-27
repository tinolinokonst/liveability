// The rows of the Compare page: one per metric, grouped by the report's
// sections, each read from a stored Swiss report (AddressMetrics) and/or a US
// report (lib/usReport.ts). Values, wording and colours follow the report
// cards; nothing is estimated where a report has no value.
//
// rank (higher = better) is set only where "better" is unambiguous, and the
// page highlights the best column per row only then. Rows whose value depends
// on the amenity search radius are only ranked when every Swiss column used
// the same radius.

import { qualityColor } from './MetricCard'
import type { UsResults } from './useUsResults'
import type { SectionId } from './report/layers'
import { SITE_STATUS_INFO, ZONE_INFO } from '@/lib/risks'
import { RADON_BAND_INFO } from '@/lib/radon'
import { stationCountLabel } from '@/lib/transitCh'
import { formatCm, HAIL_HEADLINE_YEARS, GUST_HEADLINE_YEARS, RUNOFF_CLASSES, SEISMIC_ZONES } from '@/lib/swissHazards'
import { hasFailedSource, missingMetrics } from '@/lib/metrics'
import { NOT_ENOUGH_DATA, type MissingInput } from '@/lib/scoreSummary'
import { computeUsScore } from '@/lib/usScore'
import { EPA_KIND_INFO, FLOOD_RISK_INFO, NOISE_BAND_LABEL, NRI_RATING_COLOR, pct, sviBand, usd, walkCategory } from '@/lib/usMetrics'
import { ordinal } from './UsMetricCards'
import type { UsReportKey } from '@/lib/usReport'
import type { AddressMetrics, EpaSiteKind, FloodRisk, HazardZone, NriRating } from '@/lib/types'
import { ACCENT, MUTED } from '@/lib/colors'

export type Cell =
  | { kind: 'value'; text: string; sub?: string; color?: string; rank?: number; /** Nothing in this row can be ranked against it */ unrankable?: true }
  /** The report has this metric but no value for this address */
  | { kind: 'nodata' }
  /** A stored report from before this metric existed */
  | { kind: 'notSaved' }
  /** A stored report whose source didn't answer at the time */
  | { kind: 'unavailable' }
  /** Rate limited, or a temporary source error: retried next time */
  | { kind: 'retry' }
  | { kind: 'loading' }

export interface UsSource {
  data: Partial<UsResults>
  limited: UsReportKey[]
  unavailable: UsReportKey[]
  /** Fetched live now (true) or a stored report (false): a stored 'error' is "Temporarily unavailable" */
  live: boolean
}

export interface RowDef {
  id: string
  section: SectionId | 'overall'
  label: string
  ch?: (m: AddressMetrics) => Cell
  us?: { keys: UsReportKey[]; read: (d: UsResults, errorCell: Cell) => Cell }
  /** Depends on the Swiss amenity search radius */
  radiusDependent?: boolean
}

const NO_DATA: Cell = { kind: 'nodata' }
const NOT_SAVED: Cell = { kind: 'notSaved' }
const UNAVAILABLE: Cell = { kind: 'unavailable' }

/** "1 station", "3 stations" */
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

const value = (text: string, opts: { sub?: string; color?: string; rank?: number } = {}): Cell => ({ kind: 'value', text, ...opts })
const scored = (text: string, score: number | null | undefined, sub?: string): Cell =>
  score === null || score === undefined ? value(text, { sub }) : value(text, { sub, color: qualityColor(score), rank: score })

/** A Swiss count from OpenStreetMap: undefined on reports from before the metric, null when the search failed */
const osm = (count: number | null | undefined, show: (count: number) => Cell): Cell =>
  count === undefined ? NOT_SAVED : count === null ? UNAVAILABLE : show(count)

/** What an overall score had to leave out because a source didn't answer */
function withoutLine(missing: MissingInput[]): string {
  const failed = missing.filter(x => x.reason === 'temporarily unavailable').map(x => x.label)
  return failed.length ? `Without ${failed.join(', ')} (temporarily unavailable)` : 'Without the risks (temporarily unavailable)'
}

/** Same bands and colours as the Liveability Score banner */
function overallColor(score: number): string {
  if (score >= 80) return '#22c55e'
  if (score >= 65) return '#f59e0b'
  if (score >= 50) return ACCENT
  return '#ef4444'
}

const ZONE_RANK: Record<HazardZone, number> = { none: 0, residual: 1, low: 2, medium: 3, high: 4 }
const RUNOFF_RANK = { up_to_10: 1, from_10_to_25: 2, over_25: 3 } as const
const SEISMIC_ORDER = Object.keys(SEISMIC_ZONES)
const RADON_ORDER = Object.keys(RADON_BAND_INFO)
const FLOOD_RANK: Partial<Record<FloodRisk, number>> = { minimal: 0, moderate: 1, high: 2, coastal_high: 3 }
const REAL_NRI: NriRating[] = ['Very High', 'Relatively High', 'Relatively Moderate', 'Relatively Low', 'Very Low']
const EPA_WORST: EpaSiteKind[] = ['superfund_npl', 'superfund', 'brownfield', 'tri']

/** A US cell: retry if a part it needs was limited, loading/missing if not here yet */
export function usCell(row: RowDef, src: UsSource): Cell {
  if (!row.us) return NO_DATA
  if (row.us.keys.some(k => src.limited.includes(k))) return { kind: 'retry' }
  if (row.us.keys.some(k => src.unavailable.includes(k))) return UNAVAILABLE
  if (row.us.keys.some(k => src.data[k] === undefined)) return src.live ? { kind: 'loading' } : NOT_SAVED
  return row.us.read(src.data as UsResults, src.live ? { kind: 'retry' } : UNAVAILABLE)
}

const nri = (r: { rating: NriRating; score: number | null } | null | undefined, where: string): Cell => {
  if (!r) return NO_DATA
  if (!REAL_NRI.includes(r.rating)) return value(r.rating, { sub: where, color: MUTED })
  return value(r.rating, { sub: where, color: NRI_RATING_COLOR[r.rating], rank: r.score === null ? undefined : -r.score })
}

export const ROWS: RowDef[] = [
  // ─── overall ───────────────────────────────────────────────────────────────
  {
    id: 'overall', section: 'overall', label: 'Liveability Score',
    ch: m => {
      if (m.overallScore === undefined) return NO_DATA
      if (m.overallScore === null) return value(NOT_ENOUGH_DATA, { color: MUTED })
      const color = overallColor(m.overallScore)
      // Without a source that didn't answer it isn't the same measure, so it isn't ranked (nor is the row)
      return hasFailedSource(m)
        ? { kind: 'value', text: `${m.overallScore}`, color, sub: withoutLine(missingMetrics(m)), unrankable: true }
        : value(`${m.overallScore}`, { color, rank: m.overallScore })
    },
    us: {
      keys: ['air', 'walk', 'food', 'transit', 'schools', 'safety', 'sunlight', 'noise', 'risks'],
      read: d => {
        const { score: s, notIncluded } = computeUsScore(d)
        if (s === null) return value(NOT_ENOUGH_DATA, { color: MUTED })
        return notIncluded.some(x => x.reason === 'temporarily unavailable')
          ? { kind: 'value', text: `${s}`, color: overallColor(s), sub: withoutLine(notIncluded), unrankable: true }
          : value(`${s}`, { color: overallColor(s), rank: s })
      },
    },
  },

  // ─── safety ────────────────────────────────────────────────────────────────
  {
    id: 'safety', section: 'safety', label: 'Safety / Crime',
    ch: m => m.safetyScore == null ? (m.safetyStatus === 'error' ? UNAVAILABLE : NO_DATA) : scored(`${m.safetyScore}/100`, m.safetyScore, 'Canton level'),
    us: {
      keys: ['safety'],
      read: (d, err) => {
        const s = d.safety
        if (s.status === 'error') return err
        if (s.status !== 'ok' || !s.rates || s.score === null) return NO_DATA
        const r = s.rates
        const sub = r.violent !== null ? `${r.violent.toLocaleString('en-US')} violent / 100k` : undefined
        return scored(`${s.score}/100`, s.score, sub)
      },
    },
  },
  {
    id: 'commune', section: 'safety', label: 'Commune',
    ch: m => {
      const c = m.censusData
      if (!c) return NOT_SAVED
      if (c.failed) return UNAVAILABLE
      if (!c.available || !c.commune) return NO_DATA
      return value(c.commune, { sub: c.canton ?? undefined })
    },
  },

  // ─── natural hazards ───────────────────────────────────────────────────────
  {
    id: 'hazardZone', section: 'hazards', label: 'Natural hazard zone',
    ch: m => {
      const h = m.risks?.hazards
      if (!h) return NOT_SAVED
      if (h.status === 'unavailable_canton') return value('Not available for this canton', { color: MUTED })
      if (h.status === 'not_mapped') return value('Not mapped here', { color: MUTED })
      if (h.status === 'error') return UNAVAILABLE
      if (h.status !== 'ok') return NO_DATA
      const zone = h.zone ?? 'none'
      return value(ZONE_INFO[zone].label, { color: ZONE_INFO[zone].color, rank: -ZONE_RANK[zone] })
    },
  },
  {
    id: 'runoff', section: 'hazards', label: 'Surface runoff',
    ch: m => {
      const r = m.risks?.runoff
      if (!r) return NOT_SAVED
      if (r.status === 'unavailable') return UNAVAILABLE
      if (r.status === 'none') return value('No runoff mapped', { rank: 0 })
      if (r.status !== 'ok' || !r.depth) return NO_DATA
      return value(RUNOFF_CLASSES[r.depth].legend, { sub: 'Water depth in heavy rain', rank: -RUNOFF_RANK[r.depth] })
    },
  },
  {
    id: 'hail', section: 'hazards', label: `Hail (${HAIL_HEADLINE_YEARS}-year)`,
    ch: m => {
      const h = m.risks?.hail
      if (!h) return NOT_SAVED
      if (h.status === 'unavailable') return UNAVAILABLE
      const cm = h.status === 'ok' ? h.sizes[HAIL_HEADLINE_YEARS] : null
      return cm === null ? NO_DATA : value(formatCm(cm), { sub: 'Hailstone size', rank: -cm })
    },
  },
  {
    id: 'earthquake', section: 'hazards', label: 'Earthquake zone',
    ch: m => {
      const q = m.risks?.earthquake
      if (!q) return NOT_SAVED
      if (q.status === 'unavailable') return UNAVAILABLE
      if (q.status !== 'ok' || !q.zone) return NO_DATA
      return value(SEISMIC_ZONES[q.zone].legend, { sub: 'Swiss building code', rank: -SEISMIC_ORDER.indexOf(q.zone) })
    },
  },
  {
    id: 'windstorm', section: 'hazards', label: `Windstorm (${GUST_HEADLINE_YEARS}-year)`,
    ch: m => {
      const w = m.risks?.windstorm
      if (!w) return NOT_SAVED
      if (w.status === 'unavailable') return UNAVAILABLE
      const g = w.status === 'ok' ? w.gusts.find(x => x.years === GUST_HEADLINE_YEARS) : undefined
      return g ? value(`${g.kmh} km/h`, { sub: 'Gust peak', rank: -g.kmh }) : NO_DATA
    },
  },
  {
    id: 'flood', section: 'hazards', label: 'FEMA flood zone',
    us: {
      keys: ['risks'],
      read: (d, err) => {
        const f = d.risks.flood
        if (f.status === 'error') return err
        if (f.status !== 'ok' || !f.risk) return NO_DATA
        const info = FLOOD_RISK_INFO[f.risk]
        return value(info.label, { sub: f.zone ? `Zone ${f.zone}` : undefined, color: info.color, rank: FLOOD_RANK[f.risk] === undefined ? undefined : -FLOOD_RANK[f.risk]! })
      },
    },
  },
  {
    id: 'nri', section: 'hazards', label: 'National Risk Index',
    us: {
      keys: ['risks'],
      read: (d, err) => {
        const n = d.risks.nri
        if (n.status === 'error') return err
        if (n.status !== 'ok') return NO_DATA
        return n.tract ? nri(n.tract, 'Census tract') : nri(n.county, 'County')
      },
    },
  },
  {
    id: 'wildfire', section: 'hazards', label: 'Wildfire',
    us: {
      keys: ['risks'],
      read: (d, err) => {
        const w = d.risks.wildfire
        if (w.status === 'error') return err
        if (w.status !== 'ok') return NO_DATA
        return w.tract ? nri(w.tract, 'Census tract') : nri(w.county, 'County')
      },
    },
  },

  // ─── environment ───────────────────────────────────────────────────────────
  {
    id: 'aqi', section: 'environment', label: 'Air Quality (AQI)',
    // Ranked on the AQI itself (lower is better): the 0–100 score bands tie close values
    ch: m => m.aqi == null
      ? (m.aqiStatus === 'error' ? UNAVAILABLE : NO_DATA)
      : value(`${m.aqi}`, { sub: m.aqiCategory ?? undefined, color: m.aqiScore == null ? undefined : qualityColor(m.aqiScore), rank: -m.aqi }),
    us: {
      keys: ['air'],
      read: (d, err) => {
        const a = d.air
        if (a.status === 'error') return err
        if (a.status !== 'ok' || a.aqi === null) return NO_DATA
        return value(`${a.aqi}`, { sub: a.category ?? undefined, color: a.score === null ? undefined : qualityColor(a.score), rank: -a.aqi })
      },
    },
  },
  {
    id: 'noise', section: 'environment', label: 'Noise',
    ch: m => {
      const n = m.noise
      if (!n) return NOT_SAVED
      if (n.status === 'error') return UNAVAILABLE
      if (!n.available || n.level === null) return NO_DATA
      return scored(n.level, n.score, n.db != null ? `Modeled ${n.db} dB (day)` : undefined)
    },
    us: {
      keys: ['noise'],
      read: (d, err) => {
        const n = d.noise
        if (n.status === 'error') return err
        if (n.status !== 'ok' || !n.band) return NO_DATA
        return scored(NOISE_BAND_LABEL[n.band], n.score, 'Road, rail and aviation')
      },
    },
  },
  {
    id: 'sunlight', section: 'environment', label: 'Sunlight',
    ch: m => {
      const s = m.sunlight
      if (!s) return NOT_SAVED
      if (s.status === 'error') return UNAVAILABLE
      if (!s.available || s.hoursPerYear === null) return NO_DATA
      return scored(`${s.hoursPerYear} hrs/yr`, s.score, 'Annual rooftop sunshine')
    },
    us: {
      keys: ['sunlight'],
      read: (d, err) => {
        const s = d.sunlight
        if (s.status === 'error') return err
        if (s.status !== 'ok' || s.ghi === null) return NO_DATA
        return scored(`${s.ghi} kWh/m²/day`, s.score, 'Average solar resource')
      },
    },
  },
  {
    id: 'green', section: 'environment', label: 'Green Space', radiusDependent: true,
    ch: m => osm(m.parkCount, c => scored(n(c, 'green space'), m.greenScore, `Within ${m.radius ?? 800} m`)),
  },
  {
    id: 'contamination', section: 'environment', label: 'Contaminated sites',
    ch: m => {
      const c = m.risks?.contamination
      if (!c) return NOT_SAVED
      if (c.status === 'unavailable_canton') return value('Not available for this canton', { color: MUTED })
      if (c.status === 'error') return UNAVAILABLE
      if (c.status !== 'ok') return NO_DATA
      const onSite = c.sites.filter(s => s.onSite)
      if (onSite.length) {
        // Same colour as the card: the worst status among the sites at the address
        const order = Object.keys(SITE_STATUS_INFO)
        const worst = [...onSite].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0]
        return value('Registered site at this address', { color: SITE_STATUS_INFO[worst.status].color, rank: -2 })
      }
      if (c.sites.length) return value(`${c.sites.length} within ${c.radiusM} m`, { color: '#eab308', rank: -1 })
      return value('None registered', { sub: `Within ${c.radiusM} m`, color: '#22c55e', rank: 0 })
    },
  },
  {
    id: 'radon', section: 'environment', label: 'Radon',
    ch: m => {
      if (!m.risks?.radon) return NOT_SAVED
      const r = m.risks.radon
      if (r.status === 'error') return UNAVAILABLE
      if (r.status !== 'ok' || !r.band) return NO_DATA
      const info = RADON_BAND_INFO[r.band]
      return value(info.label, { sub: 'Chance of exceeding 300 Bq/m³', color: info.color, rank: -RADON_ORDER.indexOf(r.band) })
    },
  },
  {
    id: 'epa', section: 'environment', label: 'EPA-listed sites',
    us: {
      keys: ['risks'],
      read: (d, err) => {
        const e = d.risks.epa
        if (e.status === 'error') return err
        if (e.status !== 'ok') return NO_DATA
        const worst = EPA_WORST.find(k => e.counts[k] > 0)
        return value(`${e.sites.length} within ${e.radiusMiles} mi`, { color: worst ? EPA_KIND_INFO[worst].color : '#22c55e', rank: -e.sites.length })
      },
    },
  },
  {
    id: 'dataCenters', section: 'environment', label: 'Data centers',
    us: {
      keys: ['dataCenters'],
      read: (d, err) => {
        const c = d.dataCenters
        if (c.status === 'error') return err
        if (c.status !== 'ok') return NO_DATA
        return value(`${c.facilities.length} within ${c.radiusMiles} mi`)
      },
    },
  },

  // ─── daily life ────────────────────────────────────────────────────────────
  {
    id: 'walkability', section: 'daily', label: 'Walkability', radiusDependent: true,
    ch: m => m.walkabilityScore === undefined ? NO_DATA : m.walkabilityScore === null ? UNAVAILABLE : scored(`${m.walkabilityScore}/100`, m.walkabilityScore, 'Based on nearby amenities'),
    us: {
      keys: ['walk'],
      read: (d, err) => {
        const w = d.walk
        if (w.status === 'error') return err
        if (w.status !== 'ok' || w.index === null) return NO_DATA
        const cat = walkCategory(w.index)
        return value(`${w.index} / 20`, { sub: cat.label, color: cat.color, rank: w.index })
      },
    },
  },
  {
    id: 'transit', section: 'daily', label: 'Transit Access',
    ch: m => {
      if (m.transitScore === undefined) return NO_DATA
      if (m.transitScore === null) return UNAVAILABLE
      // The score (distance and departure frequency) is what's ranked, so it's the value shown
      const t = m.transitCh
      return t?.available
        ? scored(`${m.transitScore}/100`, m.transitScore, `${stationCountLabel(t)} station${t.stationCount === 1 ? '' : 's'}${t.nearest ? ` · nearest ${t.nearest.name}` : ''}`)
        : osm(m.transitCount, c => scored(`${m.transitScore}/100`, m.transitScore, `${n(c, 'stop')} within 800 m`))
    },
    us: {
      keys: ['transit'],
      read: (d, err) => {
        const t = d.transit
        if (t.status === 'error') return err
        if (t.status !== 'ok' || !t.stops) return NO_DATA
        return t.score === null
          ? value(`${n(t.stops.count, 'stop')}`, { sub: `Within ${Math.round(t.stops.radiusKm / 1.609344 * 10) / 10} mi` })
          : scored(`${t.score}/100`, t.score, `${n(t.stops.count, 'stop')} within ${Math.round(t.stops.radiusKm / 1.609344 * 10) / 10} mi`)
      },
    },
  },
  {
    id: 'grocery', section: 'daily', label: 'Grocery Access', radiusDependent: true,
    ch: m => osm(m.groceryCount, c => scored(n(c, 'store'), m.groceryScore, `Within ${m.radius ?? 800} m`)),
    us: {
      keys: ['food'],
      read: (d, err) => {
        const f = d.food
        if (f.groceryStatus === 'error') return err
        if (f.groceryStatus !== 'ok' || !f.grocery) return NO_DATA
        return value(n(f.grocery.count, 'store'), { sub: `Within ${Math.round(f.grocery.radiusKm / 1.609344 * 10) / 10} mi`, rank: f.grocery.count })
      },
    },
  },
  {
    id: 'school', section: 'daily', label: 'Schools Nearby', radiusDependent: true,
    ch: m => osm(m.schoolCount, c => scored(n(c, 'school'), m.schoolScore, `Within ${m.radius ?? 800} m`)),
    us: {
      keys: ['schools'],
      read: (d, err) => {
        const s = d.schools
        if (s.status === 'error') return err
        if (s.status !== 'ok' || !s.schools) return NO_DATA
        return value(n(s.schools.count, 'school'), { sub: `Within ${Math.round(s.schools.radiusKm / 1.609344 * 10) / 10} mi`, rank: s.schools.count })
      },
    },
  },
  {
    id: 'healthcare', section: 'daily', label: 'Healthcare Access', radiusDependent: true,
    ch: m => osm(m.healthcareCount, c => scored(`${c} found`, m.healthcareScore, `Within ${m.radius ?? 800} m`)),
  },
  {
    id: 'dining', section: 'daily', label: 'Dining & Cafes', radiusDependent: true,
    // More cafés isn't better for everyone: shown, not ranked
    ch: m => osm(m.diningCount, c => value(`${c} found`, { sub: `Within ${m.radius ?? 800} m` })),
  },
  {
    id: 'parking', section: 'daily', label: 'Parking',
    ch: m => osm(m.parkingCount, c => value(`${c} found`, { sub: 'Within 400 m' })),
  },
  {
    id: 'worship', section: 'daily', label: 'Places of Worship',
    ch: m => osm(m.worshipCount, c => value(`${c} found`, { sub: 'Within 1.6 km' })),
  },
  {
    id: 'broadband', section: 'daily', label: 'Broadband (100 Mbps wired)',
    us: {
      keys: ['broadband'],
      read: (d, err) => {
        const b = d.broadband
        if (b.status === 'error') return err
        if (b.status !== 'ok' || !b.figures) return NO_DATA
        return value(pct(b.figures.wired100), { sub: b.county ? `Homes in ${b.county}` : 'Share of homes', rank: b.figures.wired100 })
      },
    },
  },
  {
    id: 'svi', section: 'daily', label: 'Social vulnerability',
    us: {
      keys: ['health'],
      read: (d, err) => {
        const h = d.health
        if (h.sviStatus === 'error') return err
        if (h.sviStatus !== 'ok' || !h.svi) return NO_DATA
        const band = sviBand(h.svi.overall)
        return value(`${ordinal(h.svi.overall * 100)} percentile`, { sub: band.label, color: band.color, rank: -h.svi.overall })
      },
    },
  },

  // ─── cost ──────────────────────────────────────────────────────────────────
  {
    id: 'rent', section: 'cost', label: 'Fair market rent (2 bedrooms)',
    // Cheaper isn't plainly better (it tracks what you get): shown, not ranked
    us: {
      keys: ['rent'],
      read: (d, err) => {
        const r = d.rent
        if (r.status === 'error') return err
        if (r.status !== 'ok' || !r.byBedrooms) return NO_DATA
        return value(`${usd(r.byBedrooms[2])}/mo`, { sub: r.level === 'zip' ? `ZIP ${r.zip}` : r.areaName ?? undefined })
      },
    },
  },
]

/** The US parts Compare needs (the stored report keeps all of them) */
export const COMPARE_US_KEYS: UsReportKey[] = [...new Set(ROWS.flatMap(r => r.us?.keys ?? []))]

/**
 * Index of the best cell(s) in a row, or none. Only for rows that rank
 * (rank set), with at least two ranked values that aren't all equal.
 */
export function bestOf(cells: Cell[]): Set<number> {
  if (cells.some(c => c.kind === 'value' && c.unrankable)) return new Set()
  const ranked = cells
    .map((c, i) => ({ i, rank: c.kind === 'value' ? c.rank : undefined }))
    .filter((x): x is { i: number; rank: number } => x.rank !== undefined)
  if (ranked.length < 2) return new Set()
  const max = Math.max(...ranked.map(x => x.rank))
  const min = Math.min(...ranked.map(x => x.rank))
  if (max === min) return new Set()
  return new Set(ranked.filter(x => x.rank === max).map(x => x.i))
}
