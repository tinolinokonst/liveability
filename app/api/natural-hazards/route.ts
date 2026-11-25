import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { getSwissHazards } from '@/lib/swissHazardSources'

// Surface runoff, hail, earthquake and windstorm for one Swiss address, from
// the federal maps on geo.admin.ch (lib/swissHazardSources.ts). Each of the
// four degrades on its own.
export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('natural-hazards', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const coords = parseCoords(request.nextUrl.searchParams.get('lat'), request.nextUrl.searchParams.get('lng'))
  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }
  return NextResponse.json(await getSwissHazards(coords.lat, coords.lng))
}
