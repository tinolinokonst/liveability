"use client"

import { createContext, useContext } from 'react'

// Server-side flags (lib/flags.ts), resolved in app/layout.tsx and handed to
// client components. Defaults are all off.
export interface FeatureFlags {
  radon: boolean
  /** US coverage (US_ENABLED) */
  us: boolean
  /** "Get started" opens /start rather than the search (ONBOARDING) */
  onboarding: boolean
}

const FeatureFlagsContext = createContext<FeatureFlags>({ radon: false, us: false, onboarding: false })

export function FeatureFlagsProvider({ flags, children }: { flags: FeatureFlags; children: React.ReactNode }) {
  return <FeatureFlagsContext.Provider value={flags}>{children}</FeatureFlagsContext.Provider>
}

/** Where "Get started" goes for someone who isn't signed in */
export function useStartHref(): string {
  return useFeatureFlags().onboarding ? '/start' : '/dashboard'
}

export function useFeatureFlags(): FeatureFlags {
  return useContext(FeatureFlagsContext)
}
