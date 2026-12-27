import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'
import { getSwissHazard, getSwissHazards, isSwissHazardKey } from '@/lib/swissHazardSources'

// Surface runoff, hail, earthquake and windstorm for one Swiss address, from
// the federal maps on geo.admin.ch (lib/swissHazardSources.ts). Each of the
// four degrades on its own. ?only=<one of them> looks up just that one (the
// cards' "Try again").
export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('natural-hazards', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const coords = parseCoords(request.nextUrl.searchParams.get('lat'), request.nextUrl.searchParams.get('lng'))
  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }
  const only = request.nextUrl.searchParams.get('only')
  if (only && isSwissHazardKey(only)) {
    return NextResponse.json({ [only]: await getSwissHazard(only, coords.lat, coords.lng) })
  }
  return NextResponse.json(await getSwissHazards(coords.lat, coords.lng))
}
