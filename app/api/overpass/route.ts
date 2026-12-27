import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { askOverpass } from '@/lib/overpassServer'

const ALLOWED_RADII = [400, 800, 1600, 3000]
const DEFAULT_RADIUS = 800

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('overpass', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  const { lat, lng } = coords

  const requestedRadius = Number(searchParams.get('radius'))
  const radius = ALLOWED_RADII.includes(requestedRadius) ? requestedRadius : DEFAULT_RADIUS

  // Transit and fitness centers are searched over a fixed radius, independent of the amenity radius selector
  const transitRadius = 800
  const gymRadius = 1000
  const libraryRadius = 1600
  const bankRadius = 800
  const worshipRadius = 1600
  const parkingRadius = 400

  // nwr: large parks, hospitals and stations are often relations, and shops,
  // banks and pharmacies whole buildings. "center" gives each of them a position.
  const query = `[out:json][timeout:30];
(
  nwr["shop"~"^(supermarket|grocery|convenience|food|deli|greengrocer|organic|health_food)$"](around:${radius},${lat},${lng});
  node["highway"="bus_stop"](around:${transitRadius},${lat},${lng});
  nwr["amenity"="bus_station"](around:${transitRadius},${lat},${lng});
  nwr["railway"~"^(station|halt|tram_stop)$"](around:${transitRadius},${lat},${lng});
  node["public_transport"="stop_position"](around:${transitRadius},${lat},${lng});
  nwr["leisure"~"^(park|garden)$"](around:${radius},${lat},${lng});
  nwr["landuse"="recreation_ground"](around:${radius},${lat},${lng});
  nwr["amenity"~"^(school|college|university|kindergarten)$"](around:${radius},${lat},${lng});
  nwr["amenity"~"^(hospital|clinic|pharmacy|doctors)$"](around:${radius},${lat},${lng});
  nwr["amenity"~"^(restaurant|cafe|fast_food)$"](around:${radius},${lat},${lng});
  nwr["leisure"="fitness_centre"](around:${gymRadius},${lat},${lng});
  nwr["amenity"="library"](around:${libraryRadius},${lat},${lng});
  nwr["amenity"~"^(bank|atm)$"](around:${bankRadius},${lat},${lng});
  nwr["amenity"="place_of_worship"](around:${worshipRadius},${lat},${lng});
  nwr["amenity"="parking"](around:${parkingRadius},${lat},${lng});
);
out body center;
>;
out skel qt;`

  const data = await askOverpass(query)
  return NextResponse.json(data ? { elements: data.elements, radius } : { elements: [], fallback: true, radius })
}
