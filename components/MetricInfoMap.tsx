"use client"

import { ReactNode, useState, useEffect, useLayoutEffect } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, Pane, Marker, Popup, Circle, Polygon, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Maximize2, Minimize2 } from 'lucide-react'
import { CrimeIncidentLocation, NearestAmenity } from '@/lib/types'
import { formatDistanceFor } from '@/lib/country'
import { capture } from '@/lib/analytics'
import { MOTION_SETTLED_EVENT } from './motion/tokens'
import { ACCENT, ON_ACCENT } from '@/lib/colors'

export interface LegendItem {
  color: string
  label: string
  active?: boolean
  shape?: 'circle' | 'square'
}

export interface ContextCircle {
  radiusMeters: number
  label: string
  color?: string
}

/** An official map rendered by a WMS (e.g. a cantonal hazard map), drawn over the base map */
export interface WmsOverlay {
  url: string
  layers: string
  attribution: string
  /** Only tiles inside [[south, west], [north, east]] are requested */
  bounds: [[number, number], [number, number]]
  opacity?: number
}

export interface NearestOutside {
  lat: number
  lng: number
  name: string | null
  distanceKm: number
}

interface MetricInfoMapProps {
  center: { lat: number; lng: number }
  centerLabel: ReactNode
  centerColor?: string
  markers?: NearestAmenity[]
  incidents?: CrimeIncidentLocation[]
  circleRadiusMeters?: number
  circleLabel?: ReactNode
  searchRadiusMeters?: number
  contextCircle?: ContextCircle
  nearestOutside?: NearestOutside
  legend?: LegendItem[]
  height?: number
  wmsOverlay?: WmsOverlay
  /** Markers default to OpenStreetMap amenities; set false when they come from elsewhere */
  markersFromOsm?: boolean
  /** An area to outline (e.g. a 1 km data pixel); the map frames all of it */
  areaPolygon?: { positions: [number, number][]; color: string; label: ReactNode }
  /** swisstopo only covers Switzerland; US addresses use the USGS National Map */
  basemap?: 'ch' | 'us'
  /**
   * Frame a circle of this radius around the centre, instead of whatever is
   * drawn on the map.
   */
  fitRadiusMeters?: number
}

export const POLYGON_STYLE: Record<string, { fillOpacity: number; opacity: number }> = {
  '#22c55e': { fillOpacity: 0.25, opacity: 0.7 },
  '#f97316': { fillOpacity: 0.20, opacity: 0.6 },
  '#ef4444': { fillOpacity: 0.20, opacity: 0.6 },
  '#3b82f6': { fillOpacity: 0.20, opacity: 0.6 },
  '#8b5cf6': { fillOpacity: 0.20, opacity: 0.6 },
}

// swisstopo national map, grey edition, from the federal WMTS in Web Mercator.
// Free and keyless; fair use is up to ~20,000 users/day (geo.admin.ch general
// terms of use). Darkened in globals.css on the tile pane only, so markers,
// polygons and circles keep their true colours. Native detail ends at z18;
// Leaflet upscales beyond that.
export const TILE_URL = 'https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.pixelkarte-grau/default/current/3857/{z}/{x}/{y}.jpeg'
export const SWISSTOPO_ATTRIBUTION =
  '&copy; <a href="https://www.swisstopo.admin.ch/" target="_blank" rel="noopener noreferrer">swisstopo</a>'
// Amenity markers and park polygons come from OpenStreetMap, whose licence
// requires credit wherever its data is shown
// USGS National Map topographic base map: US public domain, keyless, cached
// tiles to level 16 (Leaflet upscales beyond). Credit is requested, not required.
export const USGS_TILE_URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}'
export const USGS_ATTRIBUTION =
  '<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener noreferrer">USGS The National Map</a>'
export const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'

function MapScrollController({ enabled }: { enabled: boolean }) {
  const map = useMap()
  useEffect(() => {
    if (enabled) map.scrollWheelZoom.enable()
    else map.scrollWheelZoom.disable()
  }, [map, enabled])
  return null
}

/**
 * Leaflet finishes a zoom animation on a timer that outlives the map, and then
 * reads a map pane that is gone. Runs before react-leaflet removes the map.
 */
export function EndZoomOnUnmount() {
  const map = useMap()
  useLayoutEffect(() => () => { (map as unknown as { _animatingZoom: boolean })._animatingZoom = false }, [map])
  return null
}

/** Frames everything drawn: MapContainer ignores `bounds` when it also gets a centre and zoom */
function FitBounds({ bounds }: { bounds: L.LatLngBounds }) {
  const map = useMap()
  const key = bounds.toBBoxString()
  useEffect(() => {
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 16, animate: false })
    // key stands for the bounds, which are a new object on every render
  }, [map, key]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function FitRadius({ center, radiusMeters }: { center: { lat: number; lng: number }; radiusMeters: number }) {
  const map = useMap()
  useEffect(() => {
    map.fitBounds(L.latLng(center.lat, center.lng).toBounds(radiusMeters * 2), { padding: [8, 8] })
  }, [map, center.lat, center.lng, radiusMeters])
  return null
}

function MapResizer({ trigger }: { trigger: boolean }) {
  const map = useMap()
  useEffect(() => {
    const t = setTimeout(() => map.invalidateSize(), 300)
    return () => clearTimeout(t)
  }, [map, trigger])
  return null
}

/** Re-measure once the modal or view this map sits in has finished animating in, so no tiles stay grey */
function MotionSettledResizer() {
  const map = useMap()
  useEffect(() => {
    const onSettled = () => map.invalidateSize()
    window.addEventListener(MOTION_SETTLED_EVENT, onSettled)
    return () => window.removeEventListener(MOTION_SETTLED_EVENT, onSettled)
  }, [map])
  return null
}

const CLUSTER_DEGREES = 0.0007 // roughly ~70m grid cells for incident clustering

export function dotIcon(color: string, size = 14): L.DivIcon {
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;background:${color};border:2px solid #1a1a1a;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6)"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

export function clusterCountIcon(color: string, count: number): L.DivIcon {
  const size = count > 1 ? Math.min(34, 14 + count * 2) : 8
  const fontSize = Math.max(9, Math.min(13, size / 2.6))
  const label = count > 1 ? `<span style="color:${ON_ACCENT};font-size:${fontSize}px;font-weight:700">${count}</span>` : ''
  return L.divIcon({
    className: '',
    html: `<div style="width:${size}px;height:${size}px;background:${color};border:2px solid #1a1a1a;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

export function clusterIncidents(incidents: CrimeIncidentLocation[]): Array<{ lat: number; lng: number; count: number }> {
  const cells = new Map<string, { lat: number; lng: number; count: number }>()
  for (const inc of incidents) {
    const key = `${Math.round(inc.lat / CLUSTER_DEGREES)}:${Math.round(inc.lng / CLUSTER_DEGREES)}`
    const existing = cells.get(key)
    if (existing) {
      existing.count += 1
    } else {
      cells.set(key, { lat: inc.lat, lng: inc.lng, count: 1 })
    }
  }
  return [...cells.values()]
}

export default function MetricInfoMap({
  center,
  centerLabel,
  centerColor = ACCENT,
  markers = [],
  incidents = [],
  circleRadiusMeters,
  circleLabel,
  searchRadiusMeters,
  contextCircle,
  nearestOutside,
  legend,
  height = 380,
  wmsOverlay,
  markersFromOsm = true,
  areaPolygon,
  basemap = 'ch',
  fitRadiusMeters,
}: MetricInfoMapProps) {
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    if (!fullscreen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        setFullscreen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [fullscreen])

  const points = markers.filter(m => m.lat !== undefined && m.lng !== undefined)
  const clusters = clusterIncidents(incidents)

  const bounds: [number, number][] = [
    [center.lat, center.lng],
    ...points.map(p => [p.lat as number, p.lng as number] as [number, number]),
    ...clusters.map(c => [c.lat, c.lng] as [number, number]),
    ...(nearestOutside ? [[nearestOutside.lat, nearestOutside.lng] as [number, number]] : []),
    ...(areaPolygon?.positions ?? []),
  ]

  const mapChildren = (
    <>
      <TileLayer
        // key: Leaflet doesn't swap a TileLayer's URL in place
        key={basemap}
        url={basemap === 'us' ? USGS_TILE_URL : TILE_URL}
        attribution={[
          basemap === 'us' ? USGS_ATTRIBUTION : SWISSTOPO_ATTRIBUTION,
          ...(markersFromOsm && (points.length > 0 || nearestOutside) ? [OSM_ATTRIBUTION] : []),
        ].join(' | ')}
        maxNativeZoom={basemap === 'us' ? 16 : 18}
        maxZoom={19}
        keepBuffer={4}
        updateWhenIdle={true}
        updateWhenZooming={false}
      />

      {/* Own pane, above the base map: the dark-mode filter in globals.css is
          scoped to the tile pane and would invert the official colours */}
      {wmsOverlay && (
        <Pane name="wms-overlay" style={{ zIndex: 350 }}>
          <WMSTileLayer
            url={wmsOverlay.url}
            params={{ layers: wmsOverlay.layers, format: 'image/png', transparent: true, version: '1.3.0' }}
            attribution={wmsOverlay.attribution}
            bounds={wmsOverlay.bounds}
            opacity={wmsOverlay.opacity ?? 0.6}
            // Larger tiles mean fewer requests (geodienste.ch fair use: 10/min)
            tileSize={512}
            updateWhenIdle={true}
            updateWhenZooming={false}
          />
        </Pane>
      )}

      {contextCircle && (
        <Circle
          center={[center.lat, center.lng]}
          radius={contextCircle.radiusMeters}
          pathOptions={{
            color: contextCircle.color ?? centerColor,
            fillColor: contextCircle.color ?? centerColor,
            fillOpacity: 0.04,
            opacity: 0.25,
            weight: 1,
          }}
        >
          <Popup>{contextCircle.label}</Popup>
        </Circle>
      )}

      {areaPolygon && (
        <Polygon
          positions={areaPolygon.positions}
          pathOptions={{ color: areaPolygon.color, fillColor: areaPolygon.color, fillOpacity: 0.18, opacity: 0.9, weight: 2 }}
        >
          <Popup>{areaPolygon.label}</Popup>
        </Polygon>
      )}

      <Marker position={[center.lat, center.lng]} icon={dotIcon(centerColor, 22)}>
        <Popup>{centerLabel}</Popup>
      </Marker>

      {points.map((m, i) => {
        const popup = (
          <Popup>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-white text-xs">{m.name}</span>
              <span className="text-xs" style={{ color: '#a0a0a0' }}>
                {m.category ? `${m.category} · ` : ''}{formatDistanceFor(m.distanceKm, basemap === 'us' ? 'US' : 'CH')} away
              </span>
              {m.popupLines?.map((line, j) => (
                <span key={j} className="text-xs" style={{ color: '#a0a0a0' }}>
                  {line}
                </span>
              ))}
            </div>
          </Popup>
        )
        if (m.polygon && m.polygonColor) {
          const ps = POLYGON_STYLE[m.polygonColor] ?? { fillOpacity: 0.2, opacity: 0.6 }
          return (
            <Polygon
              key={i}
              positions={m.polygon}
              pathOptions={{
                color: m.polygonColor,
                fillColor: m.polygonColor,
                fillOpacity: ps.fillOpacity,
                opacity: ps.opacity,
                weight: 2,
              }}
            >
              {popup}
            </Polygon>
          )
        }
        return (
          <Marker key={i} position={[m.lat as number, m.lng as number]} icon={dotIcon(m.markerColor ?? '#9ca3af', 10)}>
            {popup}
          </Marker>
        )
      })}

      {nearestOutside && (
        <Marker
          position={[nearestOutside.lat, nearestOutside.lng]}
          icon={dotIcon('#ef4444', 16)}
        >
          <Popup>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-white text-xs">
                {nearestOutside.name ?? 'Nearest'}
              </span>
              <span className="text-xs" style={{ color: '#a0a0a0' }}>
                {formatDistanceFor(nearestOutside.distanceKm, basemap === 'us' ? 'US' : 'CH')} away (outside radius)
              </span>
            </div>
          </Popup>
        </Marker>
      )}

      {clusters.map((c, i) => (
        <Marker key={`incident-${i}`} position={[c.lat, c.lng]} icon={clusterCountIcon('#ef4444', c.count)}>
          <Popup>{c.count} reported incident{c.count > 1 ? 's' : ''}</Popup>
        </Marker>
      ))}

      {circleRadiusMeters !== undefined && (
        <Circle
          center={[center.lat, center.lng]}
          radius={circleRadiusMeters}
          pathOptions={{ color: '#ef4444', fillOpacity: 0.08 }}
        >
          {circleLabel && <Popup>{circleLabel}</Popup>}
        </Circle>
      )}

      {searchRadiusMeters !== undefined && (
        <Circle
          center={[center.lat, center.lng]}
          radius={searchRadiusMeters}
          pathOptions={{ color: ACCENT, fillColor: ACCENT, fillOpacity: 0.1, opacity: 0.4 }}
        />
      )}
    </>
  )

  const legendEl = legend && legend.length > 0 && (
    <div
      className="absolute bottom-2 left-2 rounded-lg px-2.5 py-2 flex flex-col gap-1 z-[1000]"
      style={{ backgroundColor: 'rgba(15,15,15,0.85)', border: '1px solid #2a2a2a' }}
    >
      {legend.map((item, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span
            className="shrink-0"
            style={{
              display: 'inline-block',
              width: 8,
              height: 8,
              backgroundColor: item.color,
              borderRadius: item.shape === 'square' ? '1px' : '50%',
              boxShadow: item.active ? `0 0 0 2px ${item.color}55` : undefined,
            }}
          />
          <span
            style={{ color: item.active ? '#ffffff' : '#e5e5e5', fontSize: 12, lineHeight: 1.15, fontWeight: item.active ? 700 : 400 }}
          >
            {item.label}
          </span>
        </div>
      ))}
    </div>
  )

  const outerStyle = fullscreen
    ? { position: 'fixed' as const, inset: 0, zIndex: 99999 }
    : { position: 'relative' as const, height, width: '100%', borderRadius: '0.75rem', overflow: 'hidden' as const }

  return (
    <div style={outerStyle}>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        <MapContainer
          center={[center.lat, center.lng]}
          zoom={14}
          style={{ height: '100%', width: '100%' }}
          className={basemap === 'us' ? 'lv-map lv-map-us' : 'lv-map'}
          scrollWheelZoom={false}
          minZoom={10}
          maxZoom={19}
        >
          <MapScrollController enabled={fullscreen} />
          <MapResizer trigger={fullscreen} />
          <MotionSettledResizer />
          <EndZoomOnUnmount />
          {fitRadiusMeters !== undefined
            ? <FitRadius center={center} radiusMeters={fitRadiusMeters} />
            : bounds.length > 1
              ? <FitBounds bounds={L.latLngBounds(bounds)} />
              : searchRadiusMeters !== undefined && <FitRadius center={center} radiusMeters={searchRadiusMeters} />}
          {mapChildren}
        </MapContainer>

        <button
          onClick={() => {
            if (!fullscreen) capture('map_fullscreen_opened')
            setFullscreen(!fullscreen)
          }}
          aria-label={fullscreen ? 'Exit fullscreen' : 'Expand map'}
          className="absolute z-[1000] rounded-lg p-1.5 transition-colors"
          style={{
            top: fullscreen ? 12 : 8,
            right: fullscreen ? 12 : 8,
            backgroundColor: 'rgba(15,15,15,0.85)',
            border: '1px solid #2a2a2a',
            color: '#e5e5e5',
          }}
        >
          {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={14} />}
        </button>

        {legendEl}
      </div>
    </div>
  )
}
