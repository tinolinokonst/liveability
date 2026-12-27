import { createClient } from './supabase'
import { AddressMetrics, GeoLocation, SavedAddress, SavedUsArea } from './types'
import { readStoredMetrics } from './metrics'
import { boundingBox, distanceM, Permit, WATCH_RADIUS_M } from './permits'
import { recentUsReport, type UsReportSnapshot } from './usReport'
import { ALL_AREAS } from './neighborhoods'

/** Fired on window whenever this tab saves or removes a saved place (AppHeader's Compare link listens) */
export const SAVED_CHANGED_EVENT = 'liveability:saved-changed'
const announce = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(SAVED_CHANGED_EVENT)) }

export async function fetchSavedAddresses(): Promise<SavedAddress[]> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('saved_addresses')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) throw error
  return (data as SavedAddress[]).map(readStored)
}

/** Reports stored before a failed lookup had its own state are corrected as they are read */
function readStored(a: SavedAddress): SavedAddress {
  return isSwissSaved(a) && a.metrics ? { ...a, metrics: readStoredMetrics(a.metrics) } : a
}

export type SwissSavedAddress = SavedAddress & { metrics: AddressMetrics }
export type UsSavedArea = SavedAddress & { metrics: SavedUsArea }

/** A US area saved from the Areas tab, rather than a Swiss address or area */
export function isUsArea(a: SavedAddress): a is UsSavedArea {
  return (a.metrics as Partial<SavedUsArea> | null)?.kind === 'us-area'
}

export function isSwissSaved(a: SavedAddress): a is SwissSavedAddress {
  return !isUsArea(a)
}

const AREA_NAMES = new Set(ALL_AREAS.map(n => n.name))

/**
 * Street addresses, which Compare works for: a Swiss address (not a saved
 * Swiss area, stored under the area's name) or a US address (not a US area).
 */
export function isStreetAddress(address: string, kind: string | null | undefined, place: string | null | undefined): boolean {
  return kind === 'us-area' ? place === 'address' : !AREA_NAMES.has(address)
}

export const isComparable = (a: SavedAddress) =>
  isStreetAddress(a.address, (a.metrics as Partial<SavedUsArea> | null)?.kind, (a.metrics as Partial<SavedUsArea> | null)?.place)

/** How many street addresses the signed-in user has saved (a light query, for the nav's Compare link) */
export async function countComparable(): Promise<number> {
  const supabase = createClient()
  const { data, error } = await supabase.from('saved_addresses').select('address, kind:metrics->>kind, place:metrics->>place')
  if (error) throw error
  return (data as Array<{ address: string; kind: string | null; place: string | null }>).filter(r => isStreetAddress(r.address, r.kind, r.place)).length
}

/** Within ~100 m: the same area picked again, not a different one */
export function sameUsArea(a: UsSavedArea, location: GeoLocation): boolean {
  return Math.abs(a.lat - location.lat) < 0.001 && Math.abs(a.lng - location.lng) < 0.001
}

export async function saveUsArea(userId: string, area: { label: string; state: string; location: GeoLocation; place?: 'address' | 'area' }): Promise<UsSavedArea> {
  const place = area.place ?? 'area'
  // US addresses keep the report on screen, so Compare can show it without fetching
  const report = place === 'address' ? recentUsReport(area.location.lat, area.location.lng) : undefined
  const metrics: SavedUsArea = { kind: 'us-area', label: area.label, state: area.state, location: area.location, savedAt: new Date().toISOString(), place, ...(report ? { report } : {}) }
  const supabase = createClient()
  const { data, error } = await supabase
    .from('saved_addresses')
    .insert({ user_id: userId, address: area.label, lat: area.location.lat, lng: area.location.lng, metrics })
    .select()
    .single()

  if (error) throw error
  announce()
  return data as UsSavedArea
}

export async function saveAddress(userId: string, metrics: AddressMetrics): Promise<SavedAddress> {
  const supabase = createClient()
  const { data, error } = await supabase
    .from('saved_addresses')
    .insert({
      user_id: userId,
      address: metrics.address,
      lat: metrics.location.lat,
      lng: metrics.location.lng,
      metrics,
    })
    .select()
    .single()

  if (error) throw error
  announce()
  return data as SavedAddress
}

export async function updateSavedAddressMetrics(id: string, metrics: AddressMetrics): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from('saved_addresses')
    .update({ metrics })
    .eq('id', id)

  if (error) throw error
}

export async function setWatch(id: string, enabled: boolean): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from('saved_addresses')
    .update({ watch_enabled: enabled })
    .eq('id', id)

  if (error) throw error
}

export interface NearbyPermit extends Permit {
  distanceM: number
}

/** Permits published in the last `days` within WATCH_RADIUS_M of a point, newest first */
export async function fetchPermitsNear(lat: number, lng: number, days = 90): Promise<NearbyPermit[]> {
  const supabase = createClient()
  const box = boundingBox(lat, lng, WATCH_RADIUS_M)
  const since = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('permits')
    .select('id, canton, address, lat, lng, project_type, published_at, source_url')
    .gte('lat', box.minLat).lte('lat', box.maxLat)
    .gte('lng', box.minLng).lte('lng', box.maxLng)
    .gte('published_at', since)
    .order('published_at', { ascending: false })
    .limit(100)

  if (error) throw error
  return (data as Permit[])
    .map(p => ({ ...p, distanceM: Math.round(distanceM(lat, lng, p.lat!, p.lng!)) }))
    .filter(p => p.distanceM <= WATCH_RADIUS_M)
}

export async function deleteSavedAddress(id: string): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase
    .from('saved_addresses')
    .delete()
    .eq('id', id)

  if (error) throw error
  announce()
}

/** The signed-in user's saved rows with these ids (others' rows are hidden by RLS) */
export async function fetchSavedByIds(ids: string[]): Promise<SavedAddress[]> {
  const supabase = createClient()
  const { data, error } = await supabase.from('saved_addresses').select('*').in('id', ids)
  if (error) throw error
  return (data as SavedAddress[]).map(readStored)
}

/** Replaces a saved US address's stored report */
export async function updateSavedUsReport(saved: UsSavedArea, report: UsReportSnapshot): Promise<SavedUsArea> {
  const metrics: SavedUsArea = { ...saved.metrics, report }
  const supabase = createClient()
  const { error } = await supabase.from('saved_addresses').update({ metrics }).eq('id', saved.id)
  if (error) throw error
  return metrics
}

/**
 * The id of the signed-in user's saved address or area at (about) this point,
 * within ~10 m, or null. Used by the heart button to show and toggle the
 * saved state, and to avoid saving the same place twice.
 */
export async function findSavedNear(lat: number, lng: number): Promise<string | null> {
  const supabase = createClient()
  const d = 0.0001
  const { data, error } = await supabase
    .from('saved_addresses')
    .select('id')
    .gte('lat', lat - d).lte('lat', lat + d)
    .gte('lng', lng - d).lte('lng', lng + d)
    .limit(1)

  if (error) throw error
  return (data?.[0] as { id: string } | undefined)?.id ?? null
}
