"use client"

// The report's own map: the address, plus the nearest essentials or whichever
// layer the focused card highlights (components/report/layers.ts). Loaded with next/dynamic, ssr:false.

import { useEffect, useRef, useState } from 'react'
import { MapContainer, TileLayer, WMSTileLayer, ZoomControl, Pane, Marker, Popup, Circle, Polygon, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  clusterCountIcon,
  clusterIncidents,
  dotIcon,
  EndZoomOnUnmount,
  OSM_ATTRIBUTION,
  POLYGON_STYLE,
  SWISSTOPO_ATTRIBUTION,
  TILE_URL,
  USGS_ATTRIBUTION,
  USGS_TILE_URL,
} from '../MetricInfoMap'
import { MOTION_SETTLED_EVENT } from '../motion/tokens'
import { formatDistanceFor } from '@/lib/country'
import type { NearestAmenity } from '@/lib/types'
import type { ReportMapLayer } from './layers'
import { ACCENT } from '@/lib/colors'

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
  // The collapsed strip is one big "Expand" button, so zoom buttons there do nothing but cover it
  return enabled ? <ZoomControl position="topleft" /> : null
}

function layerBounds(center: Center, layer: ReportMapLayer): L.LatLngBounds | null {
  if (layer.fitRadiusMeters !== undefined) return L.latLng(center.lat, center.lng).toBounds(layer.fitRadiusMeters * 2)
  const pts: L.LatLngExpression[] = []
  for (const m of layer.fitMarkers ?? layer.markers ?? []) {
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
function FitController({ center, layer, focusKey, strip }: { center: Center; layer: ReportMapLayer | null; focusKey: number; strip: boolean }) {
  const map = useMap()
  // Read through a ref: data arriving for an already-focused layer (US sources
  // answer one by one) shouldn't yank the map back after the user panned
  const layerRef = useRef(layer)
  useEffect(() => { layerRef.current = layer }, [layer]) // runs before the effect below
  const hasLayer = layer !== null
  // The default view does follow its data as it arrives, until the visitor drags the map
  const framed = layer?.fitMarkers?.length ?? 0
  const dragged = useRef(false)
  useEffect(() => {
    const onDrag = () => { dragged.current = true }
    map.on('dragstart', onDrag)
    return () => { map.off('dragstart', onDrag) }
  }, [map])
  const lastFocus = useRef(focusKey)
  useEffect(() => {
    const focusChanged = lastFocus.current !== focusKey
    if (focusChanged) { lastFocus.current = focusKey; dragged.current = false }
    if (dragged.current) return
    const current = layerRef.current
    const bounds = current ? layerBounds(center, current) : null
    if (bounds) {
      map.fitBounds(bounds, {
        // Labels sit beside their markers, on the right where they can. The strip
        // also has its chip and Expand button on top, and up to two lines of credits below
        ...(current?.labelled
          ? { paddingTopLeft: [48, strip ? 48 : 28] as L.PointTuple, paddingBottomRight: [96, strip ? 46 : 28] as L.PointTuple }
          : { padding: [32, 32] as L.PointTuple }),
        maxZoom: 17,
        // Leaflet drops a fit made while a zoom is still animating, and sources
        // can answer that close together: fits for new data are instant
        animate: focusChanged,
      })
    }
    else map.setView([center.lat, center.lng], ADDRESS_ZOOM, { animate: true })
    // focusKey: refit when a card (or the same card again) is focused
  }, [map, center.lat, center.lng, hasLayer, focusKey, framed]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// ─── labels ──────────────────────────────────────────────────────────────────

const DOT = 14
const LABEL_H = 18
type Box = { x1: number; y1: number; x2: number; y2: number }
type Side = 'right' | 'left' | 'top' | 'bottom'

const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2
const boxAt = (p: L.Point, w: number, h: number): Box => ({ x1: p.x - w / 2, y1: p.y - h / 2, x2: p.x + w / 2, y2: p.y + h / 2 })

function labelBox(p: L.Point, width: number, side: Side): Box {
  const off = DOT / 2 + 3
  if (side === 'right') return { x1: p.x + off, y1: p.y - LABEL_H / 2, x2: p.x + off + width, y2: p.y + LABEL_H / 2 }
  if (side === 'left') return { x1: p.x - off - width, y1: p.y - LABEL_H / 2, x2: p.x - off, y2: p.y + LABEL_H / 2 }
  if (side === 'top') return { x1: p.x - width / 2, y1: p.y - off - LABEL_H, x2: p.x + width / 2, y2: p.y - off }
  return { x1: p.x - width / 2, y1: p.y + off, x2: p.x + width / 2, y2: p.y + off + LABEL_H }
}

/**
 * The side each marker's label goes on at this zoom, nearest place first, so
 * that no label covers another label, a marker or the address. Null where none
 * of the four sides is free: that marker keeps its popup, and gets its label
 * once zoomed in.
 */
function placeLabels(map: L.Map, zoom: number, center: Center, markers: NearestAmenity[]): (Side | null)[] {
  const at = (lat: number, lng: number) => map.project([lat, lng], zoom)
  const points = markers.map(m => at(m.lat as number, m.lng as number))
  const taken: Box[] = [boxAt(at(center.lat, center.lng), 24, 24), ...points.map(p => boxAt(p, DOT, DOT))]
  const sides: (Side | null)[] = markers.map(() => null)
  const order = markers.map((_, i) => i).sort((a, b) => markers[a].distanceKm - markers[b].distanceKm)
  for (const i of order) {
    const width = (markers[i].category ?? '').length * 6.2 + 12
    for (const side of ['right', 'left', 'top', 'bottom'] as const) {
      const box = labelBox(points[i], width, side)
      if (taken.some(t => overlaps(box, t))) continue
      taken.push(box)
      sides[i] = side
      break
    }
  }
  return sides
}

const LABEL_POSITION: Record<Side, string> = {
  right: `left:${DOT + 3}px;top:50%;transform:translateY(-50%)`,
  left: `right:${DOT + 3}px;top:50%;transform:translateY(-50%)`,
  top: `bottom:${DOT + 3}px;left:50%;transform:translateX(-50%)`,
  bottom: `top:${DOT + 3}px;left:50%;transform:translateX(-50%)`,
}

/** `text` is one of our own category names, never a place's name, so it needs no escaping */
function labelledIcon(text: string, side: Side | null): L.DivIcon {
  const label = side === null ? '' : `<span style="position:absolute;${LABEL_POSITION[side]};height:${LABEL_H}px;line-height:${LABEL_H - 2}px;padding:0 5px;border-radius:5px;white-space:nowrap;font-size:11px;font-weight:600;color:#fff;background:rgba(15,15,15,0.88);border:1px solid #3a3a3a">${text}</span>`
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:${DOT}px;height:${DOT}px"><div style="box-sizing:border-box;width:${DOT}px;height:${DOT}px;background:${HIGHLIGHT};border:2px solid #1a1a1a;border-radius:50%;box-shadow:0 0 4px rgba(0,0,0,0.6)"></div>${label}</div>`,
    iconSize: [DOT, DOT],
    iconAnchor: [DOT / 2, DOT / 2],
  })
}

function LabelledMarkers({ center, markers, popup }: { center: Center; markers: NearestAmenity[]; popup: (m: NearestAmenity) => React.ReactNode }) {
  const map = useMap()
  const [zoom, setZoom] = useState(() => map.getZoom())
  useEffect(() => {
    const update = () => setZoom(map.getZoom())
    map.on('zoomend', update)
    return () => { map.off('zoomend', update) }
  }, [map])
  const sides = placeLabels(map, zoom, center, markers)
  return markers.map((m, i) => (
    <Marker key={i} position={[m.lat as number, m.lng as number]} icon={labelledIcon(m.category ?? '', sides[i])} title={m.category}>
      {popup(m)}
    </Marker>
  ))
}

export default function ReportMap({ center, basemap, layer, focusKey, draggable }: ReportMapProps) {
  const country = basemap === 'us' ? 'US' : 'CH'
  const markers = (layer?.markers ?? []).filter(m => m.lat !== undefined && m.lng !== undefined)
  const clusters = clusterIncidents(layer?.incidents ?? [])
  const osm = (layer?.markersFromOsm ?? true) && (markers.length > 0 || !!layer?.nearestOutside)

  const markerPopup = (m: NearestAmenity) => (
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

  return (
    <MapContainer
      center={[center.lat, center.lng]}
      zoom={ADDRESS_ZOOM}
      style={{ height: '100%', width: '100%' }}
      className={basemap === 'us' ? 'lv-map lv-map-us' : 'lv-map'}
      // The page scrolls over the map: wheel zoom would hijack it
      scrollWheelZoom={false}
      zoomControl={false}
      minZoom={7}
      maxZoom={19}
    >
      <SizeWatcher />
      <EndZoomOnUnmount />
      <DragControl enabled={draggable} />
      <FitController center={center} layer={layer} focusKey={focusKey} strip={!draggable} />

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
          pathOptions={{ color: layer.radiusColor ?? ACCENT, fillColor: layer.radiusColor ?? ACCENT, fillOpacity: 0.06, opacity: 0.4, weight: 1.5 }}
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

      {layer?.labelled ? (
        <LabelledMarkers center={center} markers={markers} popup={markerPopup} />
      ) : markers.map((m, i) => {
        const popup = markerPopup(m)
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
      <Marker position={[center.lat, center.lng]} icon={dotIcon(ACCENT, 22)} zIndexOffset={1000}>
        <Popup>This address</Popup>
      </Marker>
    </MapContainer>
  )
}
