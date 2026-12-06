"use client"

// The report's own map: the address, plus whichever layer the focused card
// highlights (components/report/layers.ts). Loaded with next/dynamic, ssr:false.

import { useEffect, useRef } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, Pane, Marker, Popup, Circle, Polygon, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  clusterCountIcon,
  clusterIncidents,
  dotIcon,
  OSM_ATTRIBUTION,
  POLYGON_STYLE,
  SWISSTOPO_ATTRIBUTION,
  TILE_URL,
  USGS_ATTRIBUTION,
  USGS_TILE_URL,
} from '../MetricInfoMap'
import { MOTION_SETTLED_EVENT } from '../motion/tokens'
import { formatDistanceFor } from '@/lib/country'
import type { ReportMapLayer } from './layers'

// Highlighted markers: amber from the palette, a size up from the modal maps
const HIGHLIGHT = '#f59e0b'
const ADDRESS_ZOOM = 15

type Center = { lat: number; lng: number }

export interface ReportMapProps {
  center: Center
  basemap: 'ch' | 'us'
  layer: ReportMapLayer | null
  focusKey: number
  /** One-finger drag pans the map; off for the collapsed mobile strip so the page still scrolls */
  draggable: boolean
}

/** Re-measure whenever the map's box changes size: split view, collapse/expand, breakpoint, motion */
function SizeWatcher() {
  const map = useMap()
  useEffect(() => {
    const el = map.getContainer()
    let frame = 0
    const remeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => map.invalidateSize({ pan: false }))
    }
    const ro = new ResizeObserver(remeasure)
    ro.observe(el)
    window.addEventListener(MOTION_SETTLED_EVENT, remeasure)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
      window.removeEventListener(MOTION_SETTLED_EVENT, remeasure)
    }
  }, [map])
  return null
}

function DragControl({ enabled }: { enabled: boolean }) {
  const map = useMap()
  useEffect(() => {
    if (enabled) map.dragging.enable()
    else map.dragging.disable()
  }, [map, enabled])
  return null
}

function layerBounds(center: Center, layer: ReportMapLayer): L.LatLngBounds | null {
  if (layer.fitRadiusMeters !== undefined) return L.latLng(center.lat, center.lng).toBounds(layer.fitRadiusMeters * 2)
  const pts: L.LatLngExpression[] = []
  for (const m of layer.markers ?? []) {
    if (m.polygon) pts.push(...m.polygon)
    else if (m.lat !== undefined && m.lng !== undefined) pts.push([m.lat, m.lng])
  }
  for (const i of layer.incidents ?? []) pts.push([i.lat, i.lng])
  if (layer.nearestOutside) pts.push([layer.nearestOutside.lat, layer.nearestOutside.lng])
  if (layer.areaPolygon) pts.push(...layer.areaPolygon.positions)
  if (pts.length) return L.latLngBounds([[center.lat, center.lng], ...pts])
  if (layer.wmsOverlay) return L.latLngBounds(layer.wmsOverlay.bounds)
  const r = layer.contextCircle?.radiusMeters ?? layer.radiusMeters
  if (r) return L.latLng(center.lat, center.lng).toBounds(r * 2)
  return null
}

/** On every focus: fit the map to the layer, or recentre on the address */
function FitController({ center, layer, focusKey }: { center: Center; layer: ReportMapLayer | null; focusKey: number }) {
  const map = useMap()
  // Read through a ref: data arriving for an already-focused layer (US sources
  // answer one by one) shouldn't yank the map back after the user panned
  const layerRef = useRef(layer)
  useEffect(() => { layerRef.current = layer }, [layer]) // runs before the effect below
  const hasLayer = layer !== null
  useEffect(() => {
    const current = layerRef.current
    const bounds = current ? layerBounds(center, current) : null
    if (bounds) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 17, animate: true })
    else map.setView([center.lat, center.lng], ADDRESS_ZOOM, { animate: true })
    // focusKey: refit when a card (or the same card again) is focused
  }, [map, center.lat, center.lng, hasLayer, focusKey]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function ReportMap({ center, basemap, layer, focusKey, draggable }: ReportMapProps) {
  const country = basemap === 'us' ? 'US' : 'CH'
  const markers = (layer?.markers ?? []).filter(m => m.lat !== undefined && m.lng !== undefined)
  const clusters = clusterIncidents(layer?.incidents ?? [])
  const osm = (layer?.markersFromOsm ?? true) && (markers.length > 0 || !!layer?.nearestOutside)

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={ADDRESS_ZOOM}
      style={{ height: '100%', width: '100%' }}
      className={basemap === 'us' ? 'lv-map lv-map-us' : 'lv-map'}
      // The page scrolls over the map: wheel zoom would hijack it
      scrollWheelZoom={false}
      minZoom={7}
      maxZoom={19}
    >
      <SizeWatcher />
      <DragControl enabled={draggable} />
      <FitController center={center} layer={layer} focusKey={focusKey} />

      <TileLayer
        key={basemap}
        url={basemap === 'us' ? USGS_TILE_URL : TILE_URL}
        attribution={[basemap === 'us' ? USGS_ATTRIBUTION : SWISSTOPO_ATTRIBUTION, ...(osm ? [OSM_ATTRIBUTION] : [])].join(' | ')}
        maxNativeZoom={basemap === 'us' ? 16 : 18}
        maxZoom={19}
        keepBuffer={4}
        updateWhenIdle={true}
        updateWhenZooming={false}
      />

      {/* Mounted only while its card is focused, so official map services are asked only then */}
      {layer?.wmsOverlay && (
        <Pane name="report-wms" style={{ zIndex: 350 }}>
          <WMSTileLayer
            key={`${layer.wmsOverlay.url}|${layer.wmsOverlay.layers}`}
            url={layer.wmsOverlay.url}
            params={{ layers: layer.wmsOverlay.layers, format: 'image/png', transparent: true, version: '1.3.0' }}
            attribution={layer.wmsOverlay.attribution}
            bounds={layer.wmsOverlay.bounds}
            opacity={layer.wmsOverlay.opacity ?? 0.6}
            tileSize={512}
            updateWhenIdle={true}
            updateWhenZooming={false}
          />
        </Pane>
      )}

      {layer?.contextCircle && (
        <Circle
          center={[center.lat, center.lng]}
          radius={layer.contextCircle.radiusMeters}
          pathOptions={{
            color: layer.contextCircle.color ?? HIGHLIGHT,
            fillColor: layer.contextCircle.color ?? HIGHLIGHT,
            fillOpacity: 0.08,
            opacity: 0.5,
            weight: 1.5,
          }}
        >
          <Popup>{layer.contextCircle.label}</Popup>
        </Circle>
      )}

      {layer?.radiusMeters !== undefined && (
        <Circle
          center={[center.lat, center.lng]}
          radius={layer.radiusMeters}
          pathOptions={{ color: layer.radiusColor ?? '#f97316', fillColor: layer.radiusColor ?? '#f97316', fillOpacity: 0.06, opacity: 0.4, weight: 1.5 }}
        />
      )}

      {layer?.areaPolygon && (
        <Polygon
          positions={layer.areaPolygon.positions}
          pathOptions={{ color: layer.areaPolygon.color, fillColor: layer.areaPolygon.color, fillOpacity: 0.22, opacity: 0.95, weight: 2 }}
        >
          <Popup>{layer.areaPolygon.label}</Popup>
        </Polygon>
      )}

      {markers.map((m, i) => {
        const popup = (
          <Popup>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-white text-xs">{m.name}</span>
              <span className="text-xs" style={{ color: '#a0a0a0' }}>
                {m.category ? `${m.category} · ` : ''}{formatDistanceFor(m.distanceKm, country)} away
              </span>
              {m.popupLines?.map((line, j) => (
                <span key={j} className="text-xs" style={{ color: '#a0a0a0' }}>{line}</span>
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
              pathOptions={{ color: m.polygonColor, fillColor: m.polygonColor, fillOpacity: ps.fillOpacity + 0.1, opacity: Math.min(1, ps.opacity + 0.3), weight: 2.5 }}
            >
              {popup}
            </Polygon>
          )
        }
        return (
          <Marker key={i} position={[m.lat as number, m.lng as number]} icon={dotIcon(m.markerColor ?? HIGHLIGHT, 12)}>
            {popup}
          </Marker>
        )
      })}

      {layer?.nearestOutside && (
        <Marker position={[layer.nearestOutside.lat, layer.nearestOutside.lng]} icon={dotIcon('#ef4444', 16)}>
          <Popup>
            <div className="flex flex-col gap-0.5">
              <span className="font-semibold text-white text-xs">{layer.nearestOutside.name ?? 'Nearest'}</span>
              <span className="text-xs" style={{ color: '#a0a0a0' }}>
                {formatDistanceFor(layer.nearestOutside.distanceKm, country)} away (outside radius)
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

      {/* The address on top of everything */}
      <Marker position={[center.lat, center.lng]} icon={dotIcon('#f97316', 22)} zIndexOffset={1000}>
        <Popup>This address</Popup>
      </Marker>
    </MapContainer>
  )
}
