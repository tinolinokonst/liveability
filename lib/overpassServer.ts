// Server-only: asks the public Overpass instances (OpenStreetMap) in turn,
// for the Swiss amenity, nearest-place and road lookups.

const OVERPASS_URLS = [
  'https://overpass.osm.ch/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
]

/** Null when no instance gave a complete answer: never the same as "nothing found" */
export async function askOverpass<T>(query: string, timeoutMs = 15000): Promise<{ elements: T[] } | null> {
  for (const url of OVERPASS_URLS) {
    const host = new URL(url).host
    try {
      const res = await fetch(url, {
        method: 'POST',
        body: new URLSearchParams({ data: query }).toString(),
        // Several instances refuse requests without these two (406 or 429)
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'liveability-switzerland/1.0',
        },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) {
        console.log(`[overpass] ${host}: status ${res.status}`)
        continue
      }
      const data = await res.json()
      // A query that ran out of time still answers 200, with a remark and only part of the places
      if (Array.isArray(data?.elements) && !data.remark?.includes('error')) return data
      console.log(`[overpass] ${host}: incomplete answer, ${data?.remark ?? 'no elements'}`)
    } catch (err) {
      console.log(`[overpass] ${host}:`, err instanceof Error ? err.message : err)
    }
  }
  return null
}
