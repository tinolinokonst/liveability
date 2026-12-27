import type { Metadata } from 'next'
import Link from 'next/link'
import NotFoundSearch from '@/components/NotFoundSearch'

export const metadata: Metadata = {
  title: 'Page not found — Liveability',
}

// Next sends this file and its client components with every page, so it stays
// small: no site header, no address suggestions.
export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-xl flex-col px-6 pb-20 pt-5">
      <Link href="/" className="self-start py-2 text-lg font-black tracking-tight text-white">Liveability</Link>
      <p className="mt-16 text-sm font-semibold text-accent sm:mt-24">404</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Page not found</h1>
      <p className="mb-8 mt-3 text-base leading-relaxed text-muted">
        The link may be wrong, or the page may have been removed. You can still check an address.
      </p>
      <NotFoundSearch />
      <Link href="/" className="mt-4 self-start py-3 text-sm font-semibold text-accent underline underline-offset-4">Go to the homepage</Link>
    </div>
  )
}
