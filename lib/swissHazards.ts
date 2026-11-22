// Four more Swiss natural hazards for the Risks section, from federal maps on
// geo.admin.ch: overland flow (surface runoff), hail, earthquake and
// windstorm. Client-safe: types, the classes each map defines, wording and
// the client fetch. Server lookups live in lib/swissHazardSources.ts.
//
// Every class and colour below is the map's own legend; nothing is scored,
// estimated or interpolated. A point the map doesn't cover, or a failed
// lookup, is "No data for this location" — never a guessed class.
//
// None of these affect the Liveability Score (lib/risks.ts riskPenalty reads
// only hazards, contamination and radon).
//
// Licence: all five datasets are "Opendata OPEN: Open use" (opendata.swiss
// terms_open, per each dataset's geocat.ch record). Attribution isn't
// required by those terms; we credit the source anyway, as for every source.

export type HazardLayerStatus = 'ok' | 'none' | 'unavailable'

export interface HazardLayerSource { label: string; url: string }

export const NO_DATA = 'No data for this location'

export const OPEN_TERMS_URL = 'https://opendata.swiss/en/terms-of-use/#terms_open'
export const GEO_ADMIN_WMS = 'https://wms.geo.admin.ch/'

// ─── surface runoff (FOEN overland flow map) ─────────────────────────────────

export const RUNOFF_LAYER = 'ch.bafu.gefaehrdungskarte-oberflaechenabfluss'
export type RunoffDepth = 'up_to_10' | 'from_10_to_25' | 'over_25'

export interface RunoffResult {
  status: HazardLayerStatus
  depth: RunoffDepth | null
  label: string
  source: HazardLayerSource
}

/** The map's legend, with its exact colours (how the class is read at a point) */
export const RUNOFF_CLASSES: Record<RunoffDepth, { label: string; legend: string; color: string; rgb: [number, number, number] }> = {
  up_to_10: { label: 'Water depth up to 10 cm in heavy rain', legend: 'Up to 10 cm', color: '#ffbdff', rgb: [255, 189, 255] },
  from_10_to_25: { label: 'Water depth 10–25 cm in heavy rain', legend: '10–25 cm', color: '#df73ff', rgb: [223, 115, 255] },
  over_25: { label: 'Water depth of 25 cm or more in heavy rain', legend: '25 cm or more', color: '#8400a8', rgb: [132, 0, 168] },
}

export const RUNOFF_SOURCE: HazardLayerSource = {
  label: 'Federal Office for the Environment FOEN, Overland flow map (Gefährdungskarte Oberflächenabfluss)',
  url: 'https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/6b59f9ee-9e5f-4b12-86cf-f8afb539ae5d',
}

/** From the map's own description; required in the modal */
export const RUNOFF_NOT_BINDING =
  'This map is indicative and not legally binding. It was modelled for all of Switzerland without checks in the field, and areas it does not mark can still be affected.'

// ─── hail (MeteoSwiss hail hazard, hailstone size) ───────────────────────────

export const HAIL_RETURN_PERIODS = [10, 20, 50, 100] as const
export type HailReturnPeriod = typeof HAIL_RETURN_PERIODS[number]
export const HAIL_HEADLINE_YEARS: HailReturnPeriod = 50
export const hailLayer = (years: HailReturnPeriod) => `ch.meteoschweiz.hagelgefaehrdung-korngroesse_${years}_jahre`

export interface HailResult {
  status: HazardLayerStatus
  /** Hailstone size in cm for each return period; null where the map has no value */
  sizes: Record<HailReturnPeriod, number | null>
  label: string
  source: HazardLayerSource
}

export const HAIL_CLASSES = [
  { max: 1.5, legend: 'Under 1.5 cm', color: '#feebe2' },
  { max: 2.5, legend: '1.5–2.5 cm', color: '#fbbbbd' },
  { max: 3.5, legend: '2.5–3.5 cm', color: '#f883ab' },
  { max: 4.5, legend: '3.5–4.5 cm', color: '#d12e8f' },
  { max: Infinity, legend: '4.5 cm or more', color: '#7a0177' },
] as const

/** The legend class a size falls in (lower bound inclusive) */
export function hailClass(cm: number): typeof HAIL_CLASSES[number] {
  return HAIL_CLASSES.find(c => cm < c.max) ?? HAIL_CLASSES[HAIL_CLASSES.length - 1]
}

export const formatCm = (cm: number) => `${Number.isInteger(cm) ? cm : cm.toFixed(1)} cm`

export const HAIL_SOURCE: HazardLayerSource = {
  label: 'MeteoSwiss, Hail hazard (hailstone size)',
  url: 'https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/6a87d3b6-aec7-4905-94b9-894fb20bb6af',
}

// ─── earthquake (FOEN: SIA 261 seismic zones, seismic subsoil classes) ───────

export const SEISMIC_ZONE_LAYER = 'ch.bafu.gefahren-gefaehrdungszonen'
export const SUBSOIL_LAYER = 'ch.bafu.gefahren-baugrundklassen'
export const MICROZONATION_LAYER = 'ch.bafu.gefahren-spektral'

export type SeismicZone = 'Z1a' | 'Z1b' | 'Z2' | 'Z3a' | 'Z3b'
export type SubsoilClass = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'

export interface EarthquakeResult {
  status: HazardLayerStatus
  zone: SeismicZone | null
  /** Only where the subsoil classes are mapped */
  subsoil: SubsoilClass | null
  /** E.g. "SIA261:2020", as the map gives it */
  subsoilStandard: string | null
  /** Where a canton has a detailed (spectral) microzonation instead */
  microzonation: { region: string; links: HazardLayerSource[] } | null
  label: string
  source: HazardLayerSource
}

export const SEISMIC_ZONES: Record<SeismicZone, { label: string; legend: string; color: string; meaning: string }> = {
  Z1a: { label: 'Seismic zone 1a, the lowest in Switzerland', legend: 'Zone 1a', color: '#ffffbe', meaning: 'The lowest of the five earthquake zones of the Swiss building code.' },
  Z1b: { label: 'Seismic zone 1b, low for Switzerland', legend: 'Zone 1b', color: '#ffd37f', meaning: 'The second-lowest of the five earthquake zones of the Swiss building code.' },
  Z2: { label: 'Seismic zone 2, moderate for Switzerland', legend: 'Zone 2', color: '#ffaa00', meaning: 'The middle of the five earthquake zones of the Swiss building code.' },
  Z3a: { label: 'Seismic zone 3a, high for Switzerland', legend: 'Zone 3a', color: '#e64c00', meaning: 'The second-highest of the five earthquake zones of the Swiss building code.' },
  Z3b: { label: 'Seismic zone 3b, the highest in Switzerland', legend: 'Zone 3b', color: '#a80000', meaning: 'The highest of the five earthquake zones of the Swiss building code.' },
}

// SIA 261 subsoil classes, in plain terms. Softer ground amplifies shaking,
// so the same earthquake shakes C–F ground harder than rock (A).
export const SUBSOIL_CLASSES: Record<SubsoilClass, { legend: string; color: string; meaning: string }> = {
  A: { legend: 'Class A', color: '#cccccc', meaning: 'rock, which shakes least' },
  B: { legend: 'Class B', color: '#686868', meaning: 'very dense, cemented gravel and sand' },
  C: { legend: 'Class C', color: '#ffd454', meaning: 'dense gravel, sand or moraine, which amplifies shaking' },
  D: { legend: 'Class D', color: '#ffff00', meaning: 'loose fine sand, silt or clay, which amplifies shaking strongly' },
  E: { legend: 'Class E', color: '#ffa100', meaning: 'a soft surface layer over rock or very dense ground, which amplifies shaking' },
  F: { legend: 'Class F', color: '#bed2ff', meaning: 'sensitive or organic ground such as peat, which needs a site-specific study' },
}

export const EARTHQUAKE_SOURCE: HazardLayerSource = {
  label: 'Federal Office for the Environment FOEN, Seismic zones SIA 261',
  url: 'https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/239a4b60-9478-4120-87d9-5671c4516269',
}
export const SUBSOIL_SOURCE: HazardLayerSource = {
  label: 'Federal Office for the Environment FOEN, Seismic subsoil classes',
  url: 'https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/812485e6-821c-412d-8504-459c6b314d1c',
}

// ─── windstorm (FOEN windstorm hazard, gust peaks) ───────────────────────────

export const GUST_LAYER = 'ch.bafu.sturm-boeenspitzen_300'
export const GUST_MAP_LAYER = 'ch.bafu.sturm-boeenspitzen_50'
export const GUST_RETURN_PERIODS = [30, 50, 100, 300] as const
export type GustReturnPeriod = typeof GUST_RETURN_PERIODS[number]
export const GUST_HEADLINE_YEARS: GustReturnPeriod = 50

export interface WindstormResult {
  status: HazardLayerStatus
  /** Gust peak in km/h with the map's ± uncertainty, per return period */
  gusts: Array<{ years: GustReturnPeriod; kmh: number; plusMinus: number }>
  label: string
  source: HazardLayerSource
}

export const GUST_CLASSES = [
  { max: 108, legend: 'Under 108 km/h', color: '#feedde' },
  { max: 144, legend: '108–144 km/h', color: '#fdbe85' },
  { max: 180, legend: '144–180 km/h', color: '#fd8d3c' },
  { max: 216, legend: '180–216 km/h', color: '#e6550d' },
  { max: Infinity, legend: 'Over 216 km/h', color: '#a63603' },
] as const

export function gustClass(kmh: number): typeof GUST_CLASSES[number] {
  return GUST_CLASSES.find(c => kmh < c.max) ?? GUST_CLASSES[GUST_CLASSES.length - 1]
}

export const WINDSTORM_SOURCE: HazardLayerSource = {
  label: 'Federal Office for the Environment FOEN, Windstorm hazard (gust peaks)',
  url: 'https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/17531a73-040c-4bd8-8d77-3f24c733b37a',
}

// ─── the four together ───────────────────────────────────────────────────────

export interface SwissHazardsResult {
  runoff: RunoffResult
  hail: HailResult
  earthquake: EarthquakeResult
  windstorm: WindstormResult
}

export const SWISS_HAZARDS_UNAVAILABLE: SwissHazardsResult = {
  runoff: { status: 'unavailable', depth: null, label: NO_DATA, source: RUNOFF_SOURCE },
  hail: { status: 'unavailable', sizes: { 10: null, 20: null, 50: null, 100: null }, label: NO_DATA, source: HAIL_SOURCE },
  earthquake: { status: 'unavailable', zone: null, subsoil: null, subsoilStandard: null, microzonation: null, label: NO_DATA, source: EARTHQUAKE_SOURCE },
  windstorm: { status: 'unavailable', gusts: [], label: NO_DATA, source: WINDSTORM_SOURCE },
}

export async function fetchSwissHazards(lat: number, lng: number): Promise<SwissHazardsResult> {
  try {
    const res = await fetch(`/api/natural-hazards?lat=${lat}&lng=${lng}`)
    if (!res.ok) return SWISS_HAZARDS_UNAVAILABLE
    return await res.json()
  } catch {
    return SWISS_HAZARDS_UNAVAILABLE
  }
}

/** A square around the address, as [[south, west], [north, east]], for a map overlay */
export function boundsAround(lat: number, lng: number, halfKm: number): [[number, number], [number, number]] {
  const dLat = halfKm / 111.32
  const dLng = halfKm / (111.32 * Math.cos((lat * Math.PI) / 180))
  return [[lat - dLat, lng - dLng], [lat + dLat, lng + dLng]]
}
