"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Settings } from 'lucide-react'
import { APP_WIDTH } from './appLayout'
import { createClient } from '@/lib/supabase'
import { countComparable, SAVED_CHANGED_EVENT } from '@/lib/savedAddresses'
import { ACCENT } from '@/lib/colors'

/**
 * Signed-in users with 2+ saved street addresses get a Compare link. Checked
 * on load and again whenever this tab saves or removes a place.
 */
function useShowCompare(guest: boolean): boolean {
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (guest) { setShow(false); return }
    let cancelled = false
    const check = async () => {
      try {
        const { data } = await createClient().auth.getSession()
        const n = data.session ? await countComparable() : 0
        if (!cancelled) setShow(n >= 2)
      } catch { /* no link is the safe default */ }
    }
    check()
    window.addEventListener(SAVED_CHANGED_EVENT, check)
    return () => { cancelled = true; window.removeEventListener(SAVED_CHANGED_EVENT, check) }
  }, [guest])
  return show
}

interface AppHeaderProps {
  currentPage: 'dashboard' | 'settings' | 'report' | 'compare'
  /** Signed out on the dashboard: Log in / Sign up instead of Settings */
  guest?: boolean
  /** Guests: where Log in / Sign up return to (default /dashboard) */
  next?: string
}

export default function AppHeader({ currentPage, guest = false, next = '/dashboard' }: AppHeaderProps) {
  const back = encodeURIComponent(next)
  const showCompare = useShowCompare(guest)
  return (
    <header
      className="sticky top-0 z-10 px-6 py-4"
      style={{ backgroundColor: '#0f0f0f', borderBottom: '1px solid #1a1a1a' }}
    >
      {/* Lined up with the page body: the dashboard's widens from lg up, Settings' doesn't */}
      <div className={`${currentPage !== 'settings' ? APP_WIDTH : 'max-w-4xl'} mx-auto flex items-center justify-between`}>
        <Link href="/" className="font-black text-white text-lg tracking-tight">
          Liveability
        </Link>
        <div className="flex items-center gap-3 sm:gap-5 whitespace-nowrap">
          <Link
            href="/how-it-works"
            className="text-sm font-medium transition-colors hidden sm:block"
            style={{ color: '#a0a0a0' }}
          >
            How It Works
          </Link>
          {currentPage !== 'dashboard' && (
            <Link
              href="/dashboard"
              className="text-sm font-medium transition-colors"
              style={{ color: '#a0a0a0' }}
            >
              Dashboard
            </Link>
          )}
          {showCompare && (
            <Link
              href="/compare"
              className="text-sm font-medium transition-colors hover:text-white"
              style={{ color: currentPage === 'compare' ? ACCENT : '#a0a0a0' }}
              aria-current={currentPage === 'compare' ? 'page' : undefined}
            >
              Compare
            </Link>
          )}
          {guest && (
            <>
              <Link href={`/auth?next=${back}`} className="text-sm font-medium transition-colors hover:text-white" style={{ color: '#a0a0a0' }}>
                Log in
              </Link>
              <Link href={`/auth?mode=signup&next=${back}`} className="text-sm font-semibold px-3 sm:px-4 py-2 rounded-lg text-on-accent transition-opacity hover:opacity-90" style={{ backgroundColor: ACCENT }}>
                Sign up
              </Link>
            </>
          )}
          {currentPage !== 'settings' && !guest && (
            <Link
              href="/settings"
              className="p-1.5 rounded-lg transition-colors"
              style={{ color: '#a0a0a0' }}
              title="Account Settings"
            >
              <Settings size={16} />
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
