"use client"

// Surface Runoff, Hail, Earthquake and Windstorm cards for the Swiss Natural
// hazards section (rendered by AddressResults). Each shows only the class its federal map
// defines at this address; data and wording live in lib/swissHazards.ts.
// None of them affect the Liveability Score.

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Activity, CloudHail, Droplets, Wind } from 'lucide-react'
import MetricInfoModal from './MetricInfoModal'
import { CardShell } from './RiskCards'
import type { LegendItem, WmsOverlay } from './MetricInfoMap'
import type { ReportLayers } from './report/layers'
import {
  boundsAround,
  formatCm,
  GEO_ADMIN_WMS,
  GUST_CLASSES,
  GUST_HEADLINE_YEARS,
  GUST_MAP_LAYER,
  gustClass,
  HAIL_CLASSES,
  HAIL_HEADLINE_YEARS,
  HAIL_RETURN_PERIODS,
  hailClass,
  hailLayer,
  NO_DATA,
  OPEN_TERMS_URL,
  RUNOFF_CLASSES,
  RUNOFF_LAYER,
  RUNOFF_NOT_BINDING,
  SEISMIC_ZONE_LAYER,
  SEISMIC_ZONES,
  SUBSOIL_CLASSES,
  SUBSOIL_SOURCE,
  type EarthquakeResult,
  type HailResult,
  type HazardLayerSource,
  type RunoffDepth,
  type RunoffResult,
  type SeismicZone,
  type WindstormResult,
} from '@/lib/swissHazards'
import { ACCENT, MUTED } from '@/lib/colors'

const MetricInfoMap = dynamic(() => import('./MetricInfoMap'), { ssr: false })

const NEUTRAL = MUTED

type Center = { lat: number; lng: number }

const ADDRESS: LegendItem = { color: ACCENT, label: 'This address' }

function overlay(layer: string, owner: string, center: Center, halfKm: number): WmsOverlay {
  return {
    url: GEO_ADMIN_WMS,
    layers: layer,
    attribution: `${owner} via <a href="https://www.geo.admin.ch" target="_blank" rel="noopener noreferrer">geo.admin.ch</a>`,
    bounds: boundsAround(center.lat, center.lng, halfKm),
    opacity: 0.65,
  }
}

/** Source plus the open-use licence, for every modal */
function sources(...s: HazardLayerSource[]) {
  return [...s, { label: 'Licence: opendata.swiss, open use (terms_open)', url: OPEN_TERMS_URL }]
}

/** retry: the lookup itself failed, which says nothing about the map covering this place */
function NoDataCard({ icon, label, sub, footer, retry }: { icon: typeof Wind; label: string; sub: string; footer: string; retry?: string }) {
  return <CardShell icon={icon} label={label} value={retry ? 'Temporarily unavailable' : NO_DATA} valueColor={MUTED} sub={sub} footer={footer} retry={retry} />
}

// ─── surface runoff ──────────────────────────────────────────────────────────

const RUNOFF_FOOTER = 'Source: FOEN overland flow map · indicative, not legally binding'

function RunoffCard({ r, center }: { r: RunoffResult; center: Center }) {
  const [open, setOpen] = useState(false)
  if (r.status === 'unavailable') {
    return <NoDataCard icon={Droplets} label="Surface Runoff" sub="The overland flow map couldn't be read at this point. Try again later." footer={RUNOFF_FOOTER} retry="runoff" />
  }
  const depth = r.depth
  const value = depth ? RUNOFF_CLASSES[depth].label : 'No runoff mapped at this address'
  const sub = depth
    ? 'Rainwater running over the ground in a rare to very rare downpour, not an overflowing river or lake.'
    : 'The map marks no overland flow here. Areas it does not mark can still be affected.'
  return (
    <>
      <CardShell icon={Droplets} label="Surface Runoff" value={value} valueColor={depth ? '#ffffff' : MUTED} sub={sub} onOpen={() => setOpen(true)} footer={RUNOFF_FOOTER} />
      {open && (
        <MetricInfoModal
          metricKey="runoff"
          value={value}
          detail={
            <>
              <p>
                {depth
                  ? <>In a heavy downpour, water running over the ground could reach <strong className="text-white">{RUNOFF_CLASSES[depth].legend.toLowerCase()}</strong> deep at this address.</>
                  : <>The map marks <strong className="text-white">no overland flow</strong> at this address.</>}
              </p>
              <p className="text-note">
                The map shows rare to very rare events, estimated as rarer than once in 100 years. It covers water
                running over the surface after heavy rain, not rivers or lakes overflowing their banks, and doesn&apos;t
                account for culverts, underpasses or protective structures. It is meant for a rough overview, at a
                scale of 1:12,500 or coarser.
              </p>
              <p className="text-note">
                For a resident this is about water reaching the building from outside: basements, garages, light wells
                and ground-floor entrances that sit low are what it can reach.
              </p>
              <div className="rounded-xl px-3 py-2.5 text-sm leading-relaxed" style={{ backgroundColor: '#f973161a', border: '1px solid #f9731633', color: ACCENT }}>
                {RUNOFF_NOT_BINDING}
              </div>
              <p className="text-note" style={{ color: NEUTRAL }}>Not part of the Liveability Score.</p>
            </>
          }
          map={
            <MetricInfoMap
              center={center}
              centerLabel="This address"
              wmsOverlay={overlay(RUNOFF_LAYER, 'Overland flow map: FOEN', center, 0.6)}
              fitRadiusMeters={250}
              legend={[ADDRESS, ...(Object.keys(RUNOFF_CLASSES) as RunoffDepth[]).map(d => ({
                color: RUNOFF_CLASSES[d].color,
                label: `Water depth ${RUNOFF_CLASSES[d].legend.toLowerCase()}`,
                shape: 'square' as const,
                active: d === depth,
              }))]}
            />
          }
          sources={sources(r.source)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

// ─── hail ────────────────────────────────────────────────────────────────────

const HAIL_FOOTER = 'Source: MeteoSwiss hail hazard maps'

function HailCard({ h, center }: { h: HailResult; center: Center }) {
  const [open, setOpen] = useState(false)
  const headline = h.sizes[HAIL_HEADLINE_YEARS]
  if (h.status !== 'ok' || headline === null) {
    return <NoDataCard icon={CloudHail} label="Hail" sub={h.status === 'none' ? 'The hail hazard map has no value here.' : 'Try again later.'} footer={HAIL_FOOTER} retry={h.status === 'unavailable' ? 'hail' : undefined} />
  }
  const others = HAIL_RETURN_PERIODS.filter(y => y !== HAIL_HEADLINE_YEARS && (y === 10 || y === 100) && h.sizes[y] !== null)
  const sub = others.map(y => `Once in ${y} years: up to ${formatCm(h.sizes[y]!)}`).join(' · ')
  const cls = hailClass(headline)
  return (
    <>
      <CardShell icon={CloudHail} label="Hail" value={h.label} valueColor="#ffffff" sub={sub} onOpen={() => setOpen(true)} footer={HAIL_FOOTER} />
      {open && (
        <MetricInfoModal
          metricKey="hail"
          value={h.label}
          detail={
            <>
              <p>
                MeteoSwiss estimates the size of the hailstones expected at this location over different spans of
                time. Larger hailstones are rarer, and do more damage.
              </p>
              <ul className="flex flex-col gap-1.5">
                {HAIL_RETURN_PERIODS.map(y => (
                  <li key={y} className="flex items-baseline justify-between gap-3">
                    <span>Once in {y} years</span>
                    <span className="text-note font-semibold text-white">
                      {h.sizes[y] === null ? 'No value' : `Up to ${formatCm(h.sizes[y]!)}`}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-note">
                For a resident: hail mainly damages what is outside or on the building&apos;s skin, such as cars, roof
                windows, solar panels, blinds and façades. The map shows {cls.legend.toLowerCase()} hailstones here once in {HAIL_HEADLINE_YEARS} years.
              </p>
              <p className="text-note" style={{ color: NEUTRAL }}>Not part of the Liveability Score.</p>
            </>
          }
          map={
            <MetricInfoMap
              center={center}
              centerLabel="This address"
              wmsOverlay={overlay(hailLayer(HAIL_HEADLINE_YEARS), 'Hail hazard: MeteoSwiss', center, 20)}
              fitRadiusMeters={10000}
              legend={[ADDRESS, ...HAIL_CLASSES.map(c => ({ color: c.color, label: `${c.legend} (${HAIL_HEADLINE_YEARS} years)`, shape: 'square' as const, active: c === cls }))]}
            />
          }
          sources={sources(h.source)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

// ─── earthquake ──────────────────────────────────────────────────────────────

const EARTHQUAKE_FOOTER = 'Source: FOEN, seismic zones of the SIA 261 building code'

function EarthquakeCard({ q, center }: { q: EarthquakeResult; center: Center }) {
  const [open, setOpen] = useState(false)
  if (q.status !== 'ok' || !q.zone) {
    return <NoDataCard icon={Activity} label="Earthquake" sub={q.status === 'none' ? 'The seismic zone map has no zone here.' : 'Try again later.'} footer={EARTHQUAKE_FOOTER} retry={q.status === 'unavailable' ? 'earthquake' : undefined} />
  }
  const zone = SEISMIC_ZONES[q.zone]
  const subsoil = q.subsoil ? SUBSOIL_CLASSES[q.subsoil] : null
  const sub = subsoil
    ? `Subsoil class ${q.subsoil}: ${subsoil.meaning}.`
    : q.microzonation
      ? `The canton has a detailed microzonation for ${q.microzonation.region}.`
      : 'No subsoil class is mapped here.'
  return (
    <>
      <CardShell icon={Activity} label="Earthquake" value={zone.label} valueColor="#ffffff" sub={sub} onOpen={() => setOpen(true)} footer={EARTHQUAKE_FOOTER} />
      {open && (
        <MetricInfoModal
          metricKey="earthquake"
          value={zone.label}
          detail={
            <>
              <p>
                <strong className="text-white">{zone.legend}.</strong> {zone.meaning} Switzerland has five zones,
                from 1a (lowest) to 3b (highest); every new building must be designed for its zone.
              </p>
              <ul className="flex flex-col gap-1.5">
                {(Object.keys(SEISMIC_ZONES) as SeismicZone[]).map(z => (
                  <li key={z} className="flex items-baseline justify-between gap-3">
                    <span style={{ color: z === q.zone ? '#ffffff' : undefined }}>{SEISMIC_ZONES[z].legend}</span>
                    <span className="inline-block w-3 h-3 rounded-sm" style={{ backgroundColor: SEISMIC_ZONES[z].color, boxShadow: z === q.zone ? '0 0 0 2px #ffffff' : undefined }} />
                  </li>
                ))}
              </ul>
              {subsoil ? (
                <p className="text-note">
                  <strong className="text-white">Subsoil class {q.subsoil}</strong>{q.subsoilStandard ? ` (${q.subsoilStandard.replace('SIA261:', 'SIA 261:')})` : ''}: {subsoil.meaning}.
                  The ground under a building changes how strongly it shakes: softer ground amplifies an earthquake more than rock does.
                </p>
              ) : q.microzonation ? (
                <p className="text-note">
                  Instead of the national subsoil classes, {q.microzonation.region} has a detailed cantonal
                  microzonation, which shows how the local ground affects shaking:{' '}
                  {q.microzonation.links.map((l, i) => (
                    <span key={l.url}>
                      {i > 0 && ', '}
                      <a href={l.url} target="_blank" rel="noopener noreferrer" className="underline" style={{ color: ACCENT }}>{l.label}</a>
                    </span>
                  ))}.
                </p>
              ) : (
                <p className="text-note">The national seismic subsoil classes aren&apos;t mapped at this address.</p>
              )}
              <p className="text-note">
                For a resident: the zone and the ground set what a building must withstand, not whether a given
                building does. Whether yours was built or upgraded to the SIA 261 earthquake rules is a question for the owner.
              </p>
              <p className="text-note" style={{ color: NEUTRAL }}>Not part of the Liveability Score.</p>
            </>
          }
          map={
            <MetricInfoMap
              center={center}
              centerLabel="This address"
              wmsOverlay={overlay(SEISMIC_ZONE_LAYER, 'Seismic zones SIA 261: FOEN', center, 25)}
              fitRadiusMeters={15000}
              legend={[ADDRESS, ...(Object.keys(SEISMIC_ZONES) as SeismicZone[]).map(z => ({ color: SEISMIC_ZONES[z].color, label: SEISMIC_ZONES[z].legend, shape: 'square' as const, active: z === q.zone }))]}
            />
          }
          sources={sources(q.source, ...(q.subsoil ? [SUBSOIL_SOURCE] : []))}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

// ─── windstorm ───────────────────────────────────────────────────────────────

const WINDSTORM_FOOTER = 'Source: FOEN windstorm hazard maps'

function WindstormCard({ w, center }: { w: WindstormResult; center: Center }) {
  const [open, setOpen] = useState(false)
  const headline = w.gusts.find(g => g.years === GUST_HEADLINE_YEARS)
  if (w.status !== 'ok' || !headline) {
    return <NoDataCard icon={Wind} label="Windstorm" sub={w.status === 'none' ? 'The windstorm map has no value here.' : 'Try again later.'} footer={WINDSTORM_FOOTER} retry={w.status === 'unavailable' ? 'windstorm' : undefined} />
  }
  const rarest = w.gusts[w.gusts.length - 1]
  const sub = rarest && rarest !== headline ? `Once in ${rarest.years} years: about ${rarest.kmh} km/h (± ${rarest.plusMinus})` : ''
  const cls = gustClass(headline.kmh)
  return (
    <>
      <CardShell icon={Wind} label="Windstorm" value={w.label} valueColor="#ffffff" sub={sub} onOpen={() => setOpen(true)} footer={WINDSTORM_FOOTER} />
      {open && (
        <MetricInfoModal
          metricKey="windstorm"
          value={w.label}
          detail={
            <>
              <p>
                The strongest wind gusts expected at this location over different spans of time, with the
                map&apos;s own uncertainty (±).
              </p>
              <ul className="flex flex-col gap-1.5">
                {w.gusts.map(g => (
                  <li key={g.years} className="flex items-baseline justify-between gap-3">
                    <span>Once in {g.years} years</span>
                    <span className="text-note font-semibold text-white">about {g.kmh} km/h (± {g.plusMinus})</span>
                  </li>
                ))}
              </ul>
              <p className="text-note">
                For a resident: storm gusts mainly damage roofs, trees, scaffolding and anything loose outside. The
                map puts this address in the {cls.legend.toLowerCase()} class once in {GUST_HEADLINE_YEARS} years.
              </p>
              <p className="text-note" style={{ color: NEUTRAL }}>Not part of the Liveability Score.</p>
            </>
          }
          map={
            <MetricInfoMap
              center={center}
              centerLabel="This address"
              wmsOverlay={overlay(GUST_MAP_LAYER, 'Windstorm hazard: FOEN', center, 20)}
              fitRadiusMeters={10000}
              legend={[ADDRESS, ...GUST_CLASSES.map(c => ({ color: c.color, label: `${c.legend} (${GUST_HEADLINE_YEARS} years)`, shape: 'square' as const, active: c === cls }))]}
            />
          }
          sources={sources(w.source)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

// ─── all four ────────────────────────────────────────────────────────────────

/** The four cards, as grid items; each only when that map's result is present */
export function swissHazardCards(r: { runoff?: RunoffResult; hail?: HailResult; earthquake?: EarthquakeResult; windstorm?: WindstormResult }, center: Center) {
  return [
    r.runoff && <RunoffCard key="runoff" r={r.runoff} center={center} />,
    r.hail && <HailCard key="hail" h={r.hail} center={center} />,
    r.earthquake && <EarthquakeCard key="earthquake" q={r.earthquake} center={center} />,
    r.windstorm && <WindstormCard key="windstorm" w={r.windstorm} center={center} />,
  ]
}

/**
 * The same federal overlays for the report map, for each card that has one
 * (the conditions mirror the cards': no map behind a "no data" card)
 */
export function swissHazardLayers(r: { runoff?: RunoffResult; hail?: HailResult; earthquake?: EarthquakeResult; windstorm?: WindstormResult }, center: Center): ReportLayers {
  const layers: ReportLayers = {}
  if (r.runoff && r.runoff.status !== 'unavailable') {
    layers.runoff = { label: 'Overland flow map · FOEN', wmsOverlay: overlay(RUNOFF_LAYER, 'Overland flow map: FOEN', center, 0.6), fitRadiusMeters: 250 }
  }
  if (r.hail?.status === 'ok' && r.hail.sizes[HAIL_HEADLINE_YEARS] !== null) {
    layers.hail = { label: 'Hail hazard · MeteoSwiss', wmsOverlay: overlay(hailLayer(HAIL_HEADLINE_YEARS), 'Hail hazard: MeteoSwiss', center, 20), fitRadiusMeters: 10000 }
  }
  if (r.earthquake?.status === 'ok' && r.earthquake.zone) {
    layers.seismic = { label: 'Seismic zones · SIA 261', wmsOverlay: overlay(SEISMIC_ZONE_LAYER, 'Seismic zones SIA 261: FOEN', center, 25), fitRadiusMeters: 15000 }
  }
  if (r.windstorm?.status === 'ok' && r.windstorm.gusts.some(g => g.years === GUST_HEADLINE_YEARS)) {
    layers.windstorm = { label: 'Windstorm hazard · FOEN', wmsOverlay: overlay(GUST_MAP_LAYER, 'Windstorm hazard: FOEN', center, 20), fitRadiusMeters: 10000 }
  }
  return layers
}
