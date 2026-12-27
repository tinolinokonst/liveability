// Which OpenStreetMap places count, shared by the amenity counts
// (lib/overpass.ts) and the nearest-place lookup (app/api/nearest), so the two
// can't disagree about what is there. Client-safe.

type Tags = Record<string, string> | undefined

/** Open to the public as far as OpenStreetMap says: private gardens and residents' parking don't count */
export function isPublicPlace(tags: Tags): boolean {
  return !['private', 'no'].includes(tags?.access ?? '')
    && !['residential', 'private'].includes(tags?.['garden:type'] ?? '')
}

/** A railway station or halt; metro stations and funiculars share the tag but aren't train stations */
export function isTrainStation(tags: Tags): boolean {
  return ['station', 'halt'].includes(tags?.railway ?? '')
    && !['subway', 'funicular', 'monorail', 'miniature'].includes(tags?.station ?? '')
}
