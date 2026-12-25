import type { Metadata } from 'next'
import Onboarding from '@/components/onboarding/Onboarding'

export const metadata: Metadata = {
  title: 'Check an address — Liveability',
  // A step on the way to a report, not a page to land on from a search engine
  robots: { index: false, follow: true },
}

export default function StartPage() {
  return <Onboarding />
}
