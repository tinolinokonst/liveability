// The report started on /start while the visitor answers the questions, and
// picked up by Address Search when they get there, so the answers cost no
// waiting time and nothing is fetched twice. One at a time, in memory.

import { fetchAddressReport, type AddressReport } from './addressReport'
import { countryOf } from './country'
import { startUsReport } from './usPreload'
import type { GeoLocation } from './types'

const TTL_MS = 5 * 60 * 1000

export interface ReportPreload {
  location: GeoLocation
  /** Null for a US address: its cards take their own data (lib/usPreload.ts) */
  report: Promise<AddressReport | null>
  /** Whether everything arrived, once it has all answered; never rejects */
  done: Promise<boolean>
}

let held: (ReportPreload & { key: string; at: number }) | null = null

const keyOf = (address: string, radius: number) => `${address.trim().toLowerCase()}|${radius}`

export function startReportPreload(address: string, location: GeoLocation, radius: number, opts: { radon: boolean }): ReportPreload {
  const us = countryOf(location) === 'US'
  const report = us ? Promise.resolve(null) : fetchAddressReport(address.trim(), location, radius, opts)
  // A failure is reported by whoever picks the report up, not as an unhandled rejection here
  const done = (us ? startUsReport(location.lat, location.lng).done : report).then(() => true, () => false)
  held = { location, report, done, key: keyOf(address, radius), at: Date.now() }
  return held
}

/** The preloaded report for this exact search, once */
export function takeReportPreload(address: string, radius: number): ReportPreload | null {
  if (!held || held.key !== keyOf(address, radius) || Date.now() - held.at > TTL_MS) return null
  const p = held
  held = null
  return p
}
