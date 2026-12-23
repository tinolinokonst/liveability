"use client"

import { useEffect, type ReactNode } from 'react'
import type { HomeVariant } from '@/lib/analytics'
import { recordHomeView, shownVariant } from '@/lib/homeExperiment'

interface HomeVariantSwitchProps {
  /** The server's pick for this request */
  picked: HomeVariant
  /** `picked` came from ?home= */
  overridden: boolean
  /** The rendered pages; app/page.tsx leaves out one that can't be needed */
  pages: Partial<Record<HomeVariant, ReactNode>>
}

/**
 * Shows the server's pick on the first homepage view, and that same version
 * again when the visitor comes back to "/" within the page load, although the
 * server has picked anew by then.
 */
export default function HomeVariantSwitch({ picked, overridden, pages }: HomeVariantSwitchProps) {
  const wanted = overridden ? picked : shownVariant() ?? picked
  const variant = pages[wanted] ? wanted : picked

  useEffect(() => recordHomeView(variant, overridden), [variant, overridden])

  return pages[variant]
}
