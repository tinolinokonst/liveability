"use client"

// The page for a shared report (/r/<id>): the same report Address Search
// shows, read-only, under a "Shared report" banner. Anyone can view it
// without an account. The heart saves the address: signed in, straight away;
// as a guest, through the sign-up prompt, after which the save is finished
// here automatically when they come back to this same link.

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Link2 } from 'lucide-react'
import AddressResults from './AddressResults'
import AppHeader from './AppHeader'
import { HouseholdProvider } from './HouseholdContext'
import ResultsHeader, { CommuneLine } from './ResultsHeader'
import SaveHeart, { useSavedState } from './SaveHeart'
import ShareButton from './ShareButton'
import { SignupPromptProvider, useSignupPrompt } from './SignupPrompt'
import { notify, ToastHost } from './Toast'
import UsResults from './UsResults'
import { useFeatureFlags } from './FeatureFlags'
import { APP_WIDTH } from './appLayout'
import { fetchAddressReport } from '@/lib/addressReport'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import { clearPendingAction, getPendingAction, GuestLimitError } from '@/lib/guest'
import { findSavedNear, saveAddress, saveUsArea } from '@/lib/savedAddresses'
import { createClient } from '@/lib/supabase'
import type { SharedReport as SharedReportRow } from '@/lib/sharedReports'
import type { AddressMetrics, GeoLocation } from '@/lib/types'
import { ACCENT } from '@/lib/colors'

const RADIUS = 800

function Report({ report, userId }: { report: SharedReportRow; userId: string | null }) {
  const flags = useFeatureFlags()
  const promptSignup = useSignupPrompt()
  const path = `/r/${report.id}`
  const location: GeoLocation = useMemo(
    () => ({ lat: report.lat, lng: report.lng, formattedAddress: report.address, country: report.country }),
    [report]
  )
  const [metrics, setMetrics] = useState<AddressMetrics | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { savedId, setSavedId, busy, setBusy, remove } = useSavedState(userId, location)

  const updateMetrics = useCallback(
    (update: (current: AddressMetrics) => AddressMetrics) => setMetrics(prev => prev && update(prev)), [])

  // Swiss: the Address Search report. US: the live US cards (UsResults).
  useEffect(() => {
    if (report.country !== 'CH') return
    let cancelled = false
    fetchAddressReport(report.address, location, RADIUS, { radon: flags.radon })
      .then(r => {
        if (cancelled) return
        if (r) setMetrics(r.metrics)
        else setError('This report could not be loaded.')
      })
      .catch(err => {
        if (cancelled) return
        setError(err instanceof GuestLimitError ? err.message : 'Some of this report could not be loaded. Please refresh to try again.')
      })
    return () => { cancelled = true }
  }, [report, location, flags.radon])

  useEffect(() => { capture('shared_report_viewed', { country: report.country }) }, [report.country])

  async function save(): Promise<boolean> {
    if (!userId) return false
    // Without its report a Swiss address has nothing to save yet
    if (report.country === 'CH' && !metrics) {
      notify('The report is still loading. Please try again in a moment.')
      return false
    }
    setBusy(true)
    try {
      const existing = await findSavedNear(report.lat, report.lng).catch(() => null)
      if (existing) { setSavedId(existing); return true }
      const row = report.country === 'CH' && metrics
        ? await saveAddress(userId, metrics)
        : await saveUsArea(userId, { label: report.address, state: '', location, place: 'address' })
      setSavedId(row.id)
      capture('address_saved')
      return true
    } catch {
      notify("Couldn't save the address. Please try again.")
      return false
    } finally {
      setBusy(false)
    }
  }

  async function toggle() {
    if (!userId) {
      promptSignup('save', { next: path, pending: { action: 'save', country: report.country, address: report.address } })
      return
    }
    if (savedId) {
      await remove().then(() => notify('Removed from saved addresses'), () => notify("Couldn't remove it. Please try again."))
    } else if (await save()) {
      notify('Address saved')
    }
  }

  // Back from sign-up (or the confirmation email) on this link: finish the save, once
  const resumed = useRef(false)
  const ready = report.country === 'US' || metrics !== null
  useEffect(() => {
    if (!userId || !ready || resumed.current) return
    const pending = getPendingAction()
    if (pending?.action !== 'save' || pending.address !== report.address) return
    resumed.current = true
    clearPendingAction()
    save().then(ok => {
      if (!ok) return
      capture('signup_completed_from_prompt', { feature: 'save' })
      notify('Address saved')
    })
    // save reads the current metrics; these are the triggers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, ready, report.address])

  const actions = (
    <>
      <SaveHeart saved={!!savedId} busy={busy} onClick={toggle} />
      <ShareButton country={report.country} url={typeof window === 'undefined' ? undefined : `${window.location.origin}${path}`} />
    </>
  )

  return (
    <div className="flex flex-col gap-4">
      <ResultsHeader title={<span className={SENSITIVE_TEXT}>{report.address}</span>} below={<CommuneLine data={metrics?.censusData} />} actions={actions} />
      {error && (
        <div className="rounded-xl px-4 py-3 text-sm text-poor" style={{ backgroundColor: '#ef44441a', border: '1px solid #ef444433' }}>
          {error}
        </div>
      )}
      {report.country === 'US' ? (
        <UsResults location={location} />
      ) : metrics ? (
        <AddressResults metrics={metrics} onUpdate={updateMetrics} />
      ) : !error && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 animate-pulse" aria-label="Loading report">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="rounded-xl p-4 h-28" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function SharedReport({ report }: { report: SharedReportRow }) {
  const [userId, setUserId] = useState<string | null | undefined>(undefined)

  useEffect(() => {
    // ?confirmed=1: arrived from the sign-up confirmation email
    const q = new URLSearchParams(window.location.search)
    if (q.get('confirmed') === '1') capture('email_confirmed')
    if (window.location.search) window.history.replaceState(null, '', window.location.pathname)
    createClient().auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null))
  }, [])

  const guest = userId === null

  return (
    <HouseholdProvider>
      <SignupPromptProvider guest={guest}>
        <div className="min-h-screen" style={{ backgroundColor: '#0f0f0f' }}>
          <AppHeader currentPage="report" guest={guest} next={`/r/${report.id}`} />
          <div className={`${APP_WIDTH} mx-auto px-6 pt-6 pb-24 sm:pb-8 flex flex-col gap-6`}>
            <div
              className="rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
              style={{ backgroundColor: '#f973161a', border: '1px solid #f9731633' }}
            >
              <p className="text-sm flex items-center gap-2" style={{ color: '#e0e0e0' }}>
                <Link2 size={15} style={{ color: ACCENT }} />
                <span className="font-semibold text-white">Shared report</span>
                <span style={{ color: '#a0a0a0' }}>·</span>
                <span>Explore your own address</span>
              </p>
              <Link
                href="/"
                className="text-sm font-semibold px-3 py-1.5 rounded-lg text-on-accent inline-flex items-center gap-1.5"
                style={{ backgroundColor: ACCENT }}
              >
                Try Liveability <ArrowRight size={14} />
              </Link>
            </div>
            <div className="rounded-2xl p-4 sm:p-6" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
              {userId === undefined
                ? <div className="text-sm" style={{ color: '#a0a0a0' }}>Loading...</div>
                : <Report report={report} userId={userId} />}
            </div>
          </div>
          <ToastHost />
        </div>
      </SignupPromptProvider>
    </HouseholdProvider>
  )
}
