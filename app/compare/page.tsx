import { Suspense } from 'react'
import type { Metadata } from 'next'
import ComparePage from '@/components/ComparePage'

export const metadata: Metadata = {
  title: 'Compare saved addresses',
  robots: { index: false, follow: false },
}

// The page reads ?ids= with useSearchParams, so it renders on the client
// inside this boundary (see the Next.js docs on useSearchParams and prerendering)
export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-screen" style={{ backgroundColor: '#0f0f0f' }} />}>
      <ComparePage />
    </Suspense>
  )
}
