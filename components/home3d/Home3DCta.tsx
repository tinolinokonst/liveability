"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useStartHref } from '@/components/FeatureFlags'
import { createClient } from '@/lib/supabase'
import { capture } from '@/lib/analytics'
import styles from './home3d.module.css'

/** Same destinations, wording, events and signed-in behaviour as components/HomePage.tsx */
export default function Home3DCta({ place }: { place: 'hero' | 'footer' }) {
  const startHref = useStartHref()
  const [loggedIn, setLoggedIn] = useState(false)

  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => setLoggedIn(!!data.session))
  }, [])

  return (
    <div className={styles.cta}>
      {loggedIn ? (
        <Link href="/dashboard">Go to Dashboard</Link>
      ) : (
        <>
          <Link href={startHref} onClick={() => capture('landing_cta_clicked', { cta: place })}>
            {place === 'hero' ? 'Start exploring for free' : 'Get started free'}
          </Link>
          {place === 'hero' && <Link href="/auth" className={styles.quiet}>Already have an account</Link>}
        </>
      )}
    </div>
  )
}
