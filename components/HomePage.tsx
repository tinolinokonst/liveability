"use client"

import { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import {
  Wind, Footprints, Trees, ShoppingCart, Bus,
  Sun, Volume2, Shield, Utensils, GraduationCap,
  Heart, BookOpen, Landmark, Building2, Car, Users,
  TriangleAlert, Wallet, HardHat,
} from 'lucide-react'
import { createClient } from '@/lib/supabase'
import SiteHeader from '@/components/SiteHeader'
import BackgroundDecor from '@/components/BackgroundDecor'
import Reveal from '@/components/Reveal'
import MotionLink from '@/components/MotionLink'
import { capture } from '@/lib/analytics'
import UsLiveBanner from '@/components/UsLiveBanner'
import CoverageNote, { BrowseKind } from '@/components/CoverageNote'
import { useFeatureFlags, useStartHref } from '@/components/FeatureFlags'
import { METRIC_COPY } from '@/lib/metricCopy'

// The wording lives in lib/metricCopy.ts, shared with the 3D homepage
const FEATURES = [
  { icon: Wind, ...METRIC_COPY.airQuality },
  { icon: Sun, ...METRIC_COPY.sunlight },
  { icon: Volume2, ...METRIC_COPY.noise },
  { icon: Shield, ...METRIC_COPY.crime },
  { icon: Footprints, ...METRIC_COPY.walkability },
  { icon: Bus, ...METRIC_COPY.transit },
  { icon: ShoppingCart, ...METRIC_COPY.groceries },
  { icon: GraduationCap, ...METRIC_COPY.schools },
  { icon: Heart, ...METRIC_COPY.healthcare },
  { icon: Users, ...METRIC_COPY.community },
  { icon: TriangleAlert, ...METRIC_COPY.risks },
  { icon: Wallet, ...METRIC_COPY.budget },
  { icon: HardHat, ...METRIC_COPY.construction },
  { icon: Utensils, ...METRIC_COPY.dining },
  { icon: Trees, ...METRIC_COPY.greenSpace },
  { icon: BookOpen, ...METRIC_COPY.libraries },
  { icon: Landmark, ...METRIC_COPY.banks },
  { icon: Building2, ...METRIC_COPY.worship },
  { icon: Car, ...METRIC_COPY.parking },
]

export default function HomePage() {
  const { us } = useFeatureFlags()
  const startHref = useStartHref()
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      setLoggedIn(!!data.session)
    })
  }, [])

  return (
    <div style={{ backgroundColor: '#0f0f0f', minHeight: '100vh' }} className="relative">
      <BackgroundDecor />
      <SiteHeader />

      {/* US visitors only, while US coverage is on; renders nothing otherwise */}
      <div className="max-w-5xl mx-auto px-6 pt-6 empty:hidden">
        <UsLiveBanner className="max-w-2xl" />
      </div>

      {/* Hero */}
      <section className="max-w-5xl mx-auto px-6 pt-12 sm:pt-20 pb-20 sm:pb-32">
        <div className="max-w-3xl">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold mb-8"
            style={{ backgroundColor: '#f973161a', color: '#f97316', border: '1px solid #f9731633' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#f97316]" />
            Free to use
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut', delay: 0.1 }}
            className="text-6xl sm:text-7xl lg:text-8xl font-black text-white leading-[0.95] mb-6 sm:mb-8 tracking-tight"
          >
            Find where<br />
            to live.
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 0 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut', delay: 0.15 }}
            className="text-sm font-semibold mb-6"
            style={{ color: '#f97316' }}
          >
            <CoverageNote />
          </motion.p>

          <motion.p
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut', delay: 0.2 }}
            className="text-lg sm:text-xl mb-10 sm:mb-12 leading-relaxed max-w-xl"
            style={{ color: '#a0a0a0' }}
          >
            Rent is one number. Your quality of life is many.{' '}
            {/* &nbsp; keeps each dash on the line with the word before it */}
            Air quality, walkability, safety, transit, green space&nbsp;— and many more&nbsp;—
            we surface what listing sites hide.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut', delay: 0.3 }}
            className="flex flex-col sm:flex-row gap-3"
          >
            {loggedIn ? (
              <MotionLink
                href="/dashboard"
                className="px-8 py-4 rounded-xl font-bold text-on-accent text-base text-center"
                style={{ backgroundColor: '#f97316' }}
              >
                Go to Dashboard
              </MotionLink>
            ) : (
              <>
                {/* Straight to the search: no account needed to look an address up */}
                <MotionLink
                  href={startHref}
                  onClick={() => capture('landing_cta_clicked', { cta: 'hero' })}
                  className="px-8 py-4 rounded-xl font-bold text-on-accent text-base text-center"
                  style={{ backgroundColor: '#f97316' }}
                >
                  Start exploring for free
                </MotionLink>
                <MotionLink
                  href="/auth"
                  className="px-8 py-4 rounded-xl font-semibold text-sm text-center"
                  style={{ backgroundColor: '#1a1a1a', color: '#a0a0a0', border: '1px solid #2a2a2a' }}
                >
                  Already have an account
                </MotionLink>
              </>
            )}
          </motion.div>
        </div>
      </section>

      {/* Features */}
      <section className="max-w-5xl mx-auto px-6 pb-20 sm:pb-32">
        <Reveal>
          <p style={{ color: '#a0a0a0' }} className="text-xs font-semibold uppercase tracking-widest mb-8">
            What we measure
          </p>
        </Reveal>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          {FEATURES.map((f, i) => (
            <Reveal key={f.label} delay={i * 0.05}>
              <motion.div
                className="rounded-xl p-4 sm:p-6 h-full"
                style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
                whileHover={{ y: -4, boxShadow: '0 12px 24px -8px rgba(249, 115, 22, 0.25)', borderColor: '#f9731666' }}
                transition={{ duration: 0.25, ease: 'easeOut' }}
              >
                <f.icon size={26} className="mb-4" style={{ color: '#f97316' }} />
                <p className="text-white font-semibold text-sm mb-1.5">{f.label}</p>
                <p style={{ color: '#a0a0a0' }} className="text-xs leading-relaxed [overflow-wrap:anywhere]">{us ? f.both : f.desc}</p>
              </motion.div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-6 pb-20 sm:pb-32">
        <Reveal>
          <div
            className="rounded-2xl px-6 py-10 sm:p-16 text-center relative overflow-hidden"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            <div
              className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full"
              style={{ background: 'radial-gradient(circle, #f9731633 0%, transparent 70%)' }}
            />
            <h2 className="text-3xl sm:text-5xl font-black text-white mb-4 tracking-tight">Ready to find home?</h2>
            <p style={{ color: '#a0a0a0' }} className="mb-8 sm:mb-10 text-base sm:text-lg">
              <BrowseKind /> — free.
            </p>
            {loggedIn ? (
              <MotionLink
                href="/dashboard"
                className="px-10 py-4 rounded-xl font-bold text-on-accent"
                style={{ backgroundColor: '#f97316' }}
              >
                Go to Dashboard
              </MotionLink>
            ) : (
              <MotionLink
                href={startHref}
                onClick={() => capture('landing_cta_clicked', { cta: 'footer' })}
                className="px-10 py-4 rounded-xl font-bold text-on-accent"
                style={{ backgroundColor: '#f97316' }}
              >
                Get started free
              </MotionLink>
            )}
          </div>
        </Reveal>
      </section>

    </div>
  )
}
