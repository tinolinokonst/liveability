'use client' // Error boundaries must be Client Components

import Link from 'next/link'

// Shown when a page fails to render. The error itself isn't shown or sent
// anywhere: its message could contain an address.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col px-6 pb-20 pt-5">
      <Link href="/" className="self-start py-2 text-lg font-black tracking-tight text-white">Liveability</Link>
      <h1 className="mt-16 text-3xl font-black tracking-tight text-white sm:mt-24 sm:text-4xl">Something went wrong</h1>
      <p className="mb-8 mt-3 text-base leading-relaxed text-muted">
        This page couldn&apos;t load. Trying again often fixes it.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => retry()}
          className="h-12 rounded-xl bg-accent px-6 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90"
        >
          Try again
        </button>
        <Link
          href="/"
          className="flex h-12 items-center justify-center rounded-xl border border-[#2a2a2a] bg-[#1a1a1a] px-6 text-sm font-semibold text-white transition-colors hover:border-accent"
        >
          Go to the homepage
        </Link>
      </div>
    </div>
  )
}
