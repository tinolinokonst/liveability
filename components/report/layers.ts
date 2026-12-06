// The report map's layers and which card shows which.
//
// Every layer is one the card modals already draw (MetricInfoMap): the same
// markers, outlines, circles and official WMS overlays, built from data the
// report already has. Nothing here fetches anything.
//
// Adding a link: give the card a <MapCard id="…"> in the report, add its id to
// CARD_LAYER below, and build that layer where the report builds its others
// (swissLayers in AddressResults, usLayers in UsResults). A card
// that isn't listed, or whose layer has no data for this address, recentres the
// map on the address instead.

import type { ReactNode } from 'react'
import type { ContextCircle, NearestOutside, WmsOverlay } from '../MetricInfoMap'
import type { CrimeIncidentLocation, NearestAmenity } from '@/lib/types'

export type LayerId =
  | 'airContext'
  | 'airMonitors'
  | 'parks'
  | 'transit'
  | 'walkability'
  | 'parking'
  | 'grocery'
  | 'food'
  | 'dining'
  | 'schools'
  | 'healthcare'
  | 'libraries'
  | 'banks'
  | 'worship'
  | 'essentials'
  | 'crime'
  | 'hazardZones'
  | 'contaminatedSites'
  | 'epaSites'
  | 'radonArea'
  | 'runoff'
  | 'hail'
  | 'seismic'
  | 'windstorm'
  | 'dataCenters'

/** cardId → the layer it highlights. Swiss and US cards share ids where they mean the same thing. */
export const CARD_LAYER: Record<string, LayerId> = {
  // Environment
  aqi: 'airContext',          // CH: area the reading represents
  usAqi: 'airMonitors',       // US: the AirNow / AQS monitors used
  green: 'parks',
  contamination: 'contaminatedSites',
  epaSites: 'epaSites',
  radon: 'radonArea',
  dataCenters: 'dataCenters',
  // Natural hazards
  hazards: 'hazardZones',
  runoff: 'runoff',
  hail: 'hail',
  earthquake: 'seismic',
  windstorm: 'windstorm',
  // Daily life
  essentials: 'essentials',
  transit: 'transit',
  walkability: 'walkability',
  parking: 'parking',
  grocery: 'grocery',
  food: 'food',
  dining: 'dining',
  school: 'schools',
  healthcare: 'healthcare',
  library: 'libraries',
  bank: 'banks',
  worship: 'worship',
  // Safety
  safety: 'crime',
}

/** What the map draws for one layer: a subset of MetricInfoMap's props */
export interface ReportMapLayer {
  /** Shown on the map while the layer is focused */
  label: string
  markers?: NearestAmenity[]
  /** Markers default to OpenStreetMap amenities (adds the OSM credit) */
  markersFromOsm?: boolean
  incidents?: CrimeIncidentLocation[]
  /** Search radius circle around the address */
  radiusMeters?: number
  radiusColor?: string
  contextCircle?: ContextCircle
  wmsOverlay?: WmsOverlay
  areaPolygon?: { positions: [number, number][]; color: string; label: ReactNode }
  nearestOutside?: NearestOutside
  /** Frame a circle of this radius instead of fitting to the features */
  fitRadiusMeters?: number
}

export type ReportLayers = Partial<Record<LayerId, ReportMapLayer>>

/** The layer a card highlights, if it has one with something to draw */
export function layerForCard(cardId: string | null, layers: ReportLayers): ReportMapLayer | null {
  if (!cardId) return null
  const id = CARD_LAYER[cardId]
  return id ? layers[id] ?? null : null
}

export type SectionId = 'safety' | 'hazards' | 'environment' | 'daily' | 'cost'

export const SECTION_LABEL: Record<SectionId, string> = {
  safety: 'Safety',
  hazards: 'Natural hazards',
  environment: 'Environment',
  daily: 'Daily life',
  cost: 'Cost',
}

/** A card that shows a Good / Fair / Poor rating, for the summary line */
export interface RatedCard {
  cardId: string
  label: string
  poor: boolean
}
