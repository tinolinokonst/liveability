"use client"

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useFeatureFlags } from './FeatureFlags'
import { isValidAddress } from '@/lib/addressInput'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import { dashboardPath } from '@/lib/guest'

/** The address box on the 404 page: opens the address's report in Address Search */
export default function NotFoundSearch() {
  const router = useRouter()
  const { us } = useFeatureFlags()
  const [query, setQuery] = useState('')
  const [invalid, setInvalid] = useState(false)

  function submit(e: FormEvent) {
    e.preventDefault()
    const address = query.trim()
    if (!isValidAddress(address, us)) {
      setInvalid(true)
      capture('search_validation_failed')
      return
    }
    router.push(dashboardPath({ tab: 'search', address }))
  }

  return (
    // Until the script has loaded, submitting just opens the search. The input
    // has no name, so an address never ends up in that request.
    <form action="/dashboard" noValidate onSubmit={submit}>
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          type="text"
          aria-label="Address"
          aria-invalid={invalid || undefined}
          aria-describedby="not-found-error"
          value={query}
          onChange={e => { setQuery(e.target.value); setInvalid(false) }}
          placeholder="Street, number and city"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className={`h-12 min-w-0 rounded-xl border bg-[#1a1a1a] px-4 text-base text-white outline-none placeholder:text-muted focus:ring-2 focus:ring-accent sm:flex-1 ${invalid ? 'border-poor' : 'border-[#2a2a2a]'} ${SENSITIVE_TEXT}`}
        />
        <button type="submit" className="h-12 rounded-xl bg-accent px-6 text-sm font-semibold text-on-accent transition-opacity hover:opacity-90">
          Check address
        </button>
      </div>
      <p id="not-found-error" role="alert" className="mt-2 text-sm text-poor empty:hidden">
        {invalid && `Enter a street, number and city, like Bahnhofstrasse 1, Zürich${us ? ' or 350 5th Ave, New York' : ''}.`}
      </p>
    </form>
  )
}
