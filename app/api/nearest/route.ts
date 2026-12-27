import { NextRequest, NextResponse } from 'next/server'
import { NearestEssentialItem, NearestEssentials } from '@/lib/types'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { roundKm } from '@/lib/format'
import { isPublicPlace, isTrainStation } from '@/lib/osmPlaces'
import { askOverpass } from '@/lib/overpassServer'

const SEARCH_RADIUS = 5000

interface Element {
  tags?: Record<string, string>
  lat?: number
  lon?: number
  center?: { lat: number; lon: number }
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function findNearest(elements: Element[], lat: number, lng: number): NearestEssentialItem | null {
  let best: NearestEssentialItem | null = null
  for (const e of elements) {
    const elat = e.lat ?? e.center?.lat
    const elon = e.lon ?? e.center?.lon
    if (elat === undefined || elon === undefined) continue
    const d = haversineKm(lat, lng, elat, elon)
    if (!best || d < best.distanceKm) {
      best = { name: e.tags?.name ?? null, distanceKm: roundKm(d), lat: elat, lng: elon }
    }
  }
  return best
}

/** Nothing is known: the client must not read these as "none nearby" */
const FAILED_RESULT: Omit<NearestEssentials, 'searchRadiusKm'> = {
  status: 'error',
  trainStation: null, busStop: null, grocery: null, hospital: null,
  pharmacy: null, school: null, library: null, park: null, bank: null,
  dining: null, worship: null, parking: null,
}

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('nearest', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const { searchParams } = request.nextUrl
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  const { lat: latN, lng: lngN } = coords

  const query = `[out:json][timeout:30];
(
  nwr["railway"~"^(station|halt)$"](around:${SEARCH_RADIUS},${latN},${lngN});
  node["highway"="bus_stop"](around:${SEARCH_RADIUS},${latN},${lngN});
  nwr["shop"~"^(supermarket|grocery|convenience|food|deli|greengrocer|organic|health_food)$"](around:${SEARCH_RADIUS},${latN},${lngN});
  nwr["amenity"~"^(hospital|pharmacy|library|bank|atm|restaurant|cafe|fast_food|place_of_worship|parking)$"](around:${SEARCH_RADIUS},${latN},${lngN});
  nwr["amenity"~"^(school|college|university|kindergarten)$"](around:${SEARCH_RADIUS},${latN},${lngN});
  nwr["leisure"~"^(park|garden)$"](around:${SEARCH_RADIUS},${latN},${lngN});
  nwr["landuse"="recreation_ground"](around:${SEARCH_RADIUS},${latN},${lngN});
);
out tags center;`

  const data = await askOverpass<Element>(query)
  if (data) {
    const els = data.elements

    return NextResponse.json({
      status: 'ok',
      trainStation: findNearest(els.filter(e => isTrainStation(e.tags)), latN, lngN),
      busStop:      findNearest(els.filter(e => e.tags?.highway === 'bus_stop'), latN, lngN),
      grocery:      findNearest(els.filter(e => ['supermarket', 'grocery', 'convenience', 'food', 'deli', 'greengrocer', 'organic', 'health_food'].includes(e.tags?.shop ?? '')), latN, lngN),
      hospital:     findNearest(els.filter(e => e.tags?.amenity === 'hospital'), latN, lngN),
      pharmacy:     findNearest(els.filter(e => e.tags?.amenity === 'pharmacy'), latN, lngN),
      school:       findNearest(els.filter(e => ['school', 'college', 'university', 'kindergarten'].includes(e.tags?.amenity ?? '')), latN, lngN),
      library:      findNearest(els.filter(e => e.tags?.amenity === 'library'), latN, lngN),
      park:         findNearest(els.filter(e => (e.tags?.leisure === 'park' || e.tags?.leisure === 'garden' || e.tags?.landuse === 'recreation_ground') && isPublicPlace(e.tags)), latN, lngN),
      bank:         findNearest(els.filter(e => ['bank', 'atm'].includes(e.tags?.amenity ?? '')), latN, lngN),
      dining:       findNearest(els.filter(e => ['restaurant', 'cafe', 'fast_food'].includes(e.tags?.amenity ?? '')), latN, lngN),
      worship:      findNearest(els.filter(e => e.tags?.amenity === 'place_of_worship'), latN, lngN),
      parking:      findNearest(els.filter(e => e.tags?.amenity === 'parking' && isPublicPlace(e.tags)), latN, lngN),
      searchRadiusKm: SEARCH_RADIUS / 1000,
    } satisfies NearestEssentials)
  }

  return NextResponse.json({ ...FAILED_RESULT, searchRadiusKm: SEARCH_RADIUS / 1000 })
}
