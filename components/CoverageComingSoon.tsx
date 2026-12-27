"use client"

import { MapPin } from 'lucide-react'
import { COUNTRIES, countryOf } from '@/lib/country'
import type { GeoLocation } from '@/lib/types'
import UsResults from './UsResults'
import { SENSITIVE_TEXT } from '@/lib/analytics'
import { ACCENT, MUTED } from '@/lib/colors'


/**
 * Results for an address outside Switzerland, under Address Search's own
 * header. For the US: the US results (score, budget and every card,
 * components/UsResults.tsx), then the address's Census geographies. Any other country would show only
 * what is known about it — none resolves today.
 */
export default function CoverageComingSoon({ location }: { location: GeoLocation }) {
  const country = COUNTRIES[countryOf(location)]
  const us = location.us

  if (country.code === 'US') {
    return (
      <div className="flex flex-col gap-4">
        <UsResults location={location} />
        {/* Which areas the tract and county cards describe */}
        <div className="flex flex-col gap-2 text-note" style={{ color: MUTED }}>
          {us ? (
            <dl className={`grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 ${SENSITIVE_TEXT}`}>
              <dt>State</dt>
              <dd>{us.stateName} ({us.stateAbbr}) · FIPS {us.stateFips}</dd>
              <dt>County</dt>
              <dd>{us.countyName} · FIPS {us.stateFips}{us.countyFips}</dd>
              <dt>Census tract</dt>
              <dd>{us.tractName} · GEOID {us.tractGeoid}</dd>
            </dl>
          ) : (
            <p>Census geographies are temporarily unavailable for this address.</p>
          )}
          <p>Distances are in miles and costs in US dollars.</p>
        </div>
      </div>
    )
  }

  return (
    <section className="rounded-2xl p-5 flex flex-col gap-4" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
      <div className="flex items-start gap-3">
        <MapPin size={18} className="shrink-0 mt-0.5" style={{ color: ACCENT }} />
        <div className="min-w-0">
          <p className={`text-white font-semibold ${SENSITIVE_TEXT}`}>{location.formattedAddress}</p>
          <p className="text-sm" style={{ color: MUTED }}>{country.name}</p>
        </div>
      </div>
      <p className="text-sm" style={{ color: MUTED }}>
        Liveability scores for addresses in the {country.name} are on their way — we&apos;re adding the data sources now.
      </p>
    </section>
  )
}
