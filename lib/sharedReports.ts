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

/** How long a link lives; mirrors the expires_at default in 2026-12-06_shared_reports_expiry.sql */
export const SHARE_TTL_MONTHS = 12

/** A link as its owner sees it in the Shared links list */
export interface OwnSharedLink {
  id: string
  address: string
  country: CountryCode
  created_at: string
  expires_at: string
}

type Row = SharedReport & { created_at: string; expires_at?: string | null }

/**
 * When a row expires. expires_at is read from the row; until the expiry
 * migration has been applied the column doesn't exist, so it falls back to
 * created_at + SHARE_TTL_MONTHS, the same rule the migration backfills with.
 */
function expiresAt(row: Row): Date {
  if (row.expires_at) return new Date(row.expires_at)
  const d = new Date(row.created_at)
  d.setUTCMonth(d.getUTCMonth() + SHARE_TTL_MONTHS)
  return d
}

/**
 * The shared report for a link id, or null when there is none, it has
 * expired (the daily cron job deletes it later), or the database is
 * unreachable. Wrapped in React's cache so generateMetadata and the page
 * share one lookup per request. select('*') rather than naming expires_at,
 * so the page keeps working before the migration that adds it.
 */
export const getSharedReport = cache(async (id: string): Promise<SharedReport | null> => {
  if (!SHARE_ID.test(id)) return null
  const admin = getAdminClient()
  if (!admin) return null
  const { data, error } = await admin
    .from('shared_reports')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    console.error('[shared-reports] lookup failed:', error.message)
    return null
  }
  const row = data as Row | null
  if (!row || expiresAt(row).getTime() <= Date.now()) return null
  return { id: row.id, address: row.address, lat: row.lat, lng: row.lng, country: row.country }
})

/** The unexpired links one account made, newest first. Null if the database is unreachable. */
export async function listOwnSharedLinks(userId: string): Promise<OwnSharedLink[] | null> {
  const admin = getAdminClient()
  if (!admin) return null
  const { data, error } = await admin
    .from('shared_reports')
    .select('*')
    .eq('created_by', userId)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) {
    console.error('[shared-reports] list failed:', error.message)
    return null
  }
  const now = Date.now()
  return (data as Row[])
    .map(row => ({ row, expires: expiresAt(row) }))
    .filter(({ expires }) => expires.getTime() > now)
    .map(({ row, expires }) => ({
      id: row.id,
      address: row.address,
      country: row.country,
      created_at: row.created_at,
      expires_at: expires.toISOString(),
    }))
}

/**
 * Deletes a link if, and only if, it belongs to userId: the created_by match
 * is part of the delete itself, so another account's id deletes nothing.
 * 'deleted', 'not_found' (no such link of theirs) or 'error'.
 */
export async function deleteOwnSharedLink(id: string, userId: string): Promise<'deleted' | 'not_found' | 'error'> {
  if (!SHARE_ID.test(id)) return 'not_found'
  const admin = getAdminClient()
  if (!admin) return 'error'
  const { data, error } = await admin
    .from('shared_reports')
    .delete()
    .eq('id', id)
    .eq('created_by', userId)
    .select('id')
  if (error) {
    console.error('[shared-reports] delete failed:', error.message)
    return 'error'
  }
  return data && data.length > 0 ? 'deleted' : 'not_found'
}
