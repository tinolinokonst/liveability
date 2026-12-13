import { NextRequest, NextResponse } from 'next/server'
import { guardRequestOrGuest, guestDailyQuota } from '@/lib/apiGuard'
import { parseCoords } from '@/lib/coords'

// Swiss range for max annual rooftop sunshine hours, used to scale to a 0-100 score.
// Sampled from the Google Solar API at the city centres this app covers: Lugano
// 1001, Basel 1115, Zürich 1179, Geneva 1244, Lausanne 1266, Bern 1273 h/yr.
//
// The original 1000-2200 bounds were a US range that put every Swiss address in
// the bottom quarter. A first pass at 950-1500 still topped out at 59/100
// nationally, which is below the 70 that the UI labels "Good" — so no Swiss
// address could earn a good rating no matter how sunny. The 1350 ceiling maps
// the real national spread onto the full width of the scale: sunny Bern lands
// around 81, shaded Lugano around 13.
const MIN_HOURS = 950
const MAX_HOURS = 1350

const UNAVAILABLE = { score: null, hoursPerYear: null, available: false, message: 'Solar data not available for this building' }

// Google Solar is billed per call: all guests together get this many a day.
// Once spent, guests quietly get "not available" (the search still works);
// signed-in users are never affected.
const GUEST_DAILY_CAP = 1000

export async function GET(request: NextRequest) {
  const guard = await guardRequestOrGuest('sunlight', 60, 20, 3600)
  if ('response' in guard) return guard.response

  const searchParams = request.nextUrl.searchParams
  const coords = parseCoords(searchParams.get('lat'), searchParams.get('lng'))

  if (!coords) {
    return NextResponse.json({ error: 'Valid Switzerland lat and lng are required' }, { status: 400 })
  }

  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY
  if (!apiKey) {
    return NextResponse.json(UNAVAILABLE)
  }

  if (guard.user === null && !(await guestDailyQuota('sunlight', GUEST_DAILY_CAP))) {
    return NextResponse.json(UNAVAILABLE)
  }

  const url = `https://solar.googleapis.com/v1/buildingInsights:findClosest?location.latitude=${coords.lat}&location.longitude=${coords.lng}`

  try {
    // The key goes in a header, never the URL (URLs end up in logs). no-store:
    // the response is over Next's 2 MB data-cache limit anyway, so it was never cached
    const res = await fetch(url, { cache: 'no-store', headers: { 'X-Goog-Api-Key': apiKey } })

    if (!res.ok) {
      console.log(`Solar API fetch failed: status ${res.status}`)
      return NextResponse.json(UNAVAILABLE)
    }

    const data = await res.json()
    const hours = data?.solarPotential?.maxSunshineHoursPerYear

    if (typeof hours !== 'number') {
      return NextResponse.json(UNAVAILABLE)
    }

    const score = Math.round(Math.max(0, Math.min(100, ((hours - MIN_HOURS) / (MAX_HOURS - MIN_HOURS)) * 100)))

    return NextResponse.json({ score, hoursPerYear: Math.round(hours), available: true })
  } catch (err) {
    console.log('Solar API fetch error:', err)
    return NextResponse.json(UNAVAILABLE)
  }
}
