import { NextRequest, NextResponse } from 'next/server'
import { getAdminClient, guardRequest, guardRequestOrGuest, guestDailyQuota } from '@/lib/apiGuard'
import { countryFromCoords, isCountryCode, type CountryCode } from '@/lib/country'
import { usEnabled } from '@/lib/flags'
import { reverseGeocodeCh } from '@/lib/geoAdmin'
import { reverseGeocodeUs } from '@/lib/geocodeServer'
import { listOwnSharedLinks, newShareId } from '@/lib/sharedReports'

// POST /api/share  { lat, lng, country }  →  { url }
//
// Makes a public, read-only link (/r/<id>) to an address report. Guests may
// share too: they are limited per IP (the HMAC'd key in lib/apiGuard.ts) to
// 20 an hour, signed-in users per account to 60. The limit is checked before
// anything else, so every lookup below counts against it.
//
// The address shown on the link is never taken from the client: it is
// reverse-geocoded here from the coordinates (geo.admin.ch's building
// register for Switzerland, the app's Google geocoder for the US), so a link
// can't put arbitrary text on a liveability.live page. Any `address` in the
// body is ignored. No address found → 422, and no link is made.
//
// The row is written with the service role; shared_reports has RLS on and no
// policies.

const MAX_ADDRESS = 300
/** Google is billed per call: all guests together get this many US lookups a day */
const GUEST_US_DAILY_CAP = 1000

class LookupUnavailable extends Error {}

async function addressAt(lat: number, lng: number, country: CountryCode, guest: boolean): Promise<string | null> {
  if (country === 'CH') {
    try {
      return await reverseGeocodeCh(lat, lng)
    } catch {
      throw new LookupUnavailable()
    }
  }
  const key = process.env.GOOGLE_MAPS_SERVER_KEY
  if (!key) {
    console.error('[share] GOOGLE_MAPS_SERVER_KEY is not configured')
    throw new LookupUnavailable()
  }
  if (guest && !(await guestDailyQuota('share-reverse-geocode', GUEST_US_DAILY_CAP))) throw new LookupUnavailable()
  try {
    return await reverseGeocodeUs(lat, lng, key)
  } catch {
    throw new LookupUnavailable()
  }
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6
}

export async function POST(request: NextRequest) {
  const guard = await guardRequestOrGuest('share', 60, 20, 3600)
  if ('response' in guard) return guard.response

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  const { lat, lng, country } = (body ?? {}) as Record<string, unknown>

  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return NextResponse.json({ error: 'Invalid coordinates' }, { status: 400 })
  }
  // The coordinates must fall inside the country claimed, and that country
  // must be one we cover (the US only while US_ENABLED is on)
  if (!isCountryCode(country) || countryFromCoords(lat, lng) !== country || (country === 'US' && !usEnabled())) {
    return NextResponse.json({ error: 'Address is outside Switzerland and the United States' }, { status: 400 })
  }

  let address: string | null
  try {
    address = await addressAt(lat, lng, country, !guard.user)
  } catch {
    return NextResponse.json({ error: 'Sharing is temporarily unavailable. Please try again later.' }, { status: 503 })
  }
  const text = address?.replace(/\s+/g, ' ').trim().slice(0, MAX_ADDRESS)
  if (!text) {
    return NextResponse.json({ error: "We couldn't find a street address at this location to share." }, { status: 422 })
  }

  const admin = getAdminClient()
  if (!admin) return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })

  // 60 random bits make a collision vanishingly rare; retry anyway rather than fail
  for (let attempt = 0; attempt < 3; attempt++) {
    const id = newShareId()
    const { error } = await admin.from('shared_reports').insert({
      id,
      address: text,
      lat: round6(lat),
      lng: round6(lng),
      country,
      created_by: guard.user?.id ?? null,
    })
    if (!error) return NextResponse.json({ url: new URL(`/r/${id}`, request.nextUrl.origin).toString() })
    if (error.code !== '23505') {
      console.error('[share] insert failed:', error.message)
      return NextResponse.json({ error: 'Could not create the link. Please try again.' }, { status: 500 })
    }
  }
  return NextResponse.json({ error: 'Could not create the link. Please try again.' }, { status: 500 })
}

// GET /api/share  →  { links: OwnSharedLink[] }
//
// The signed-in user's own unexpired links, for the Shared links list on the
// Saved tab. The account comes from the session cookie, never the request.
export async function GET() {
  const guard = await guardRequest('share-list', 120, 3600)
  if ('response' in guard) return guard.response
  const links = await listOwnSharedLinks(guard.user.id)
  if (!links) return NextResponse.json({ error: 'Could not load your shared links.' }, { status: 500 })
  return NextResponse.json({ links }, { headers: { 'Cache-Control': 'no-store' } })
}
