// Shared reports, server side: the public /r/<id> links made by the Share
// button. The table (supabase/migrations/2026-12-06_shared_reports.sql) has
// RLS on and no policies, so it is only reached here and in app/api/share,
// with the service-role client.

import { cache } from 'react'
import { randomBytes } from 'node:crypto'
import { getAdminClient } from './apiGuard'
import type { CountryCode } from './country'

export interface SharedReport {
  id: string
  address: string
  lat: number
  lng: number
  country: CountryCode
}

export const SHARE_ID_LENGTH = 10
const SHARE_ID = /^[A-Za-z0-9_-]{10}$/
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** 10 random URL-safe characters (60 bits). 256 is a multiple of 64, so each is unbiased. */
export function newShareId(): string {
  return Array.from(randomBytes(SHARE_ID_LENGTH), b => ALPHABET[b & 63]).join('')
}

/**
 * The shared report for a link id, or null when there is none (or the
 * database is unreachable). Wrapped in React's cache so generateMetadata and
 * the page share one lookup per request.
 */
export const getSharedReport = cache(async (id: string): Promise<SharedReport | null> => {
  if (!SHARE_ID.test(id)) return null
  const admin = getAdminClient()
  if (!admin) return null
  const { data, error } = await admin
    .from('shared_reports')
    .select('id, address, lat, lng, country')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    console.error('[shared-reports] lookup failed:', error.message)
    return null
  }
  return (data as SharedReport | null) ?? null
})
