"use client"

import { useState, useEffect } from 'react'
import { Sparkles } from 'lucide-react'
import { createClient } from '@/lib/supabase'
import AddressSearch from '@/components/AddressSearch'
import AddressCompare from '@/components/AddressCompare'
import NeighborhoodFinder from '@/components/NeighborhoodFinder'
import SharedLinks from '@/components/SharedLinks'
import SavedAddresses from '@/components/SavedAddresses'
import AiMatch from '@/components/AiMatch'
import AppHeader from '@/components/AppHeader'
import FeedbackButton from '@/components/FeedbackButton'
import UsLiveBanner from '@/components/UsLiveBanner'
import UsAreaFinder from '@/components/UsAreaFinder'
import { useVisitorCountry } from '@/components/VisitorCountry'
import CoverageNote, { AddressKind } from '@/components/CoverageNote'
import { HouseholdProvider } from '@/components/HouseholdContext'
import { useFeatureFlags } from '@/components/FeatureFlags'
import { AddressMetrics, AiMatchListingsState } from '@/lib/types'
import { APP_WIDTH } from '@/components/appLayout'
import { Expand, StaggerItem, ViewSwap } from '@/components/motion'
import { SignupButtons, SignupPromptProvider, PROMPT_COPY } from '@/components/SignupPrompt'
import { notify, ToastHost } from '@/components/Toast'
import { capture } from '@/lib/analytics'
import { clearPendingAction, getPendingAction } from '@/lib/guest'
import { parsePriorities, setPriorities } from '@/lib/priorities'
import { captureIfNewAccount } from '@/lib/newAccount'
import { saveUsArea } from '@/lib/savedAddresses'
import { ACCENT, MUTED, ON_ACCENT } from '@/lib/colors'

type Tab = 'search' | 'neighborhoods' | 'saved' | 'ai-match'
const TAB_ORDER: Tab[] = ['search', 'neighborhoods', 'saved', 'ai-match']

// Resume parameters (lib/guest.ts dashboardPath): what a guest was looking
// at before signing up, and ?confirmed=1 from the sign-up confirmation link
function readResumeParams() {
  if (typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  const tab = q.get('tab')
  const radius = Number(q.get('radius'))
  return {
    tab: (TAB_ORDER as string[]).includes(tab ?? '') ? (tab as Tab) : null,
    address: q.get('address'),
    radius: [400, 800, 1600, 3000].includes(radius) ? radius : null,
    area: q.get('area'),
    areas: q.get('areas') === 'US' ? 'US' as const : q.get('areas') === 'CH' ? 'CH' as const : null,
    first: parsePriorities(q.get('first')),
    confirmed: q.get('confirmed') === '1',
    google: q.get('via') === 'google',
  }
}

function Dashboard() {
  const { us } = useFeatureFlags()
  const [userId, setUserId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('search')
  const [compared, setCompared] = useState<AddressMetrics[]>([])
  const [loading, setLoading] = useState(true)

  // AI Match state — lifted so results persist across tab switches
  const [aiDescription, setAiDescription] = useState('')
  const [aiResponse, setAiResponse] = useState('')
  const [aiListingsState, setAiListingsState] = useState<AiMatchListingsState | null>(null)

  // Navigation targets
  const [targetNeighborhood, setTargetNeighborhood] = useState<string | null>(null)
  const [neighborhoodNavSource, setNeighborhoodNavSource] = useState<'ai-match' | 'saved' | null>(null)
  const [targetAddress, setTargetAddress] = useState<string | null>(null)
  // Address to pre-fill in Search when navigating from Neighborhoods (no "back" button shown)
  const [neighborhoodSearchAddress, setNeighborhoodSearchAddress] = useState<string | null>(null)
  // Address Search has a report on screen or on its way: the page heading and
  // the search panel's own make room for it
  const [reportShown, setReportShown] = useState(false)
  const compact = tab === 'search' && reportShown
  const [initialRadius, setInitialRadius] = useState<number | null>(null)
  // Slide direction for the tab swap: following a link into a detail view goes
  // forward, its "Back to ..." goes back; plain tab clicks follow tab order
  const [navDir, setNavDir] = useState<1 | -1 | undefined>(undefined)
  // Areas tab country; US visitors start on the US. A Swiss area opened from
  // AI Match or Saved always shows the Swiss view.
  const visitorCountry = useVisitorCountry()
  const [areaCountry, setAreaCountry] = useState<'CH' | 'US'>(() => (us && visitorCountry === 'US' ? 'US' : 'CH'))
  const areaView = us && !targetNeighborhood ? areaCountry : 'CH'

  function navigate(next: Tab, dir: 1 | -1) {
    setNavDir(dir)
    setTab(next)
  }

  // Signed out is fine: the dashboard runs in guest mode (userId null), and
  // features that need an account ask for one (components/SignupPrompt.tsx)
  useEffect(() => {
    const resume = readResumeParams()
    if (resume) {
      if (resume.tab) setTab(resume.tab)
      if (resume.address) setNeighborhoodSearchAddress(resume.address)
      if (resume.radius) setInitialRadius(resume.radius)
      if (resume.area) setTargetNeighborhood(resume.area)
      if (resume.areas) setAreaCountry(resume.areas)
      if (resume.first.length) setPriorities(resume.first)
      if (resume.confirmed) capture('email_confirmed')
      // Once read, a refresh shouldn't redo them
      if (window.location.search) window.history.replaceState(null, '', '/dashboard')
    }
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      setUserId(data.session?.user.id ?? null)
      if (resume?.google) captureIfNewAccount(data.session?.user)
      setLoading(false)
    })
  }, [])

  // A US area a guest asked to save: saved once they're signed in. (Addresses
  // and Swiss areas are finished by AddressSearch / NeighborhoodFinder, which
  // have the results to save.)
  useEffect(() => {
    if (!userId) return
    const pending = getPendingAction()
    if (pending?.action !== 'save-us-area') return
    clearPendingAction()
    saveUsArea(userId, pending)
      .then(() => {
        capture('signup_completed_from_prompt', { feature: 'save' })
        notify('Area saved')
      })
      .catch(() => notify("Couldn't save the area. Please try again."))
  }, [userId])

  function addToCompare(metrics: AddressMetrics) {
    setCompared(prev => {
      if (prev.find(a => a.id === metrics.id)) return prev
      if (prev.length >= 3) return [...prev.slice(1), metrics]
      return [...prev, metrics]
    })
  }

  function removeFromCompare(id: string) {
    setCompared(prev => prev.filter(a => a.id !== id))
  }

  // Manual tab bar click — clears all navigation targets
  function handleTabClick(newTab: Tab) {
    setTargetNeighborhood(null)
    setNeighborhoodNavSource(null)
    setTargetAddress(null)
    setNeighborhoodSearchAddress(null)
    setNavDir(undefined)
    setTab(newTab)
  }

  // AI Match → neighborhood detail
  function handleViewNeighborhood(name: string) {
    setTargetNeighborhood(name)
    setNeighborhoodNavSource('ai-match')
    navigate('neighborhoods', 1)
  }

  // Saved Addresses → neighborhood detail
  function handleViewNeighborhoodFromSaved(name: string) {
    setTargetNeighborhood(name)
    setNeighborhoodNavSource('saved')
    navigate('neighborhoods', 1)
  }

  // AI Match → address search (shows "back to AI Match" button)
  function handleViewAddress(address: string) {
    setTargetAddress(address)
    setNeighborhoodSearchAddress(null)
    navigate('search', 1)
  }

  // Neighborhood detail → address search (no back button — neutral navigation)
  function handleViewAddressFromNeighborhood(address: string) {
    setNeighborhoodSearchAddress(address)
    setTargetAddress(null)
    navigate('search', 1)
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#0f0f0f' }}>
        <div className="text-sm" style={{ color: '#a0a0a0' }}>Loading...</div>
      </div>
    )
  }

  return (
    <SignupPromptProvider guest={!userId}>
    <div className="min-h-screen" style={{ backgroundColor: '#0f0f0f' }}>
      <AppHeader currentPage="dashboard" guest={!userId} />

      <div className={`${APP_WIDTH} mx-auto px-6 ${compact ? 'pt-4' : 'pt-8'} pb-24 sm:pb-8`}>
        {/* Page title */}
        {/* Heading, banner and tab bar are centred on the page */}
        {compact ? <h1 className="sr-only">Address report</h1> : <div className="mb-8 text-center">
          <h1 className="text-2xl sm:text-3xl font-black text-white mb-2">Find your next home base</h1>
          <p style={{ color: '#a0a0a0' }} className="text-sm">
            Search any address or explore area rankings
          </p>
          <p className="text-xs font-semibold mt-1" style={{ color: ACCENT }}>
            <CoverageNote />
          </p>
        </div>}

        {/* US visitors only, while US coverage is on; renders nothing otherwise */}
        {!compact && <UsLiveBanner className="mb-8 max-w-2xl mx-auto" />}

        {/* Tabs */}
        <div
          className={`grid ${compact ? 'grid-cols-4 mb-3 sm:mb-4' : 'grid-cols-2 mb-8'} sm:flex sm:flex-wrap gap-1 p-1 rounded-xl sm:w-fit sm:mx-auto`}
          style={{ backgroundColor: '#1a1a1a' }}
        >
          {([
            { key: 'search' as Tab,        label: 'Address Search',  short: 'Search', icon: null },
            { key: 'neighborhoods' as Tab, label: 'Areas',           short: 'Areas',  icon: null },
            { key: 'saved' as Tab,         label: 'Saved Addresses', short: 'Saved',  icon: null },
            { key: 'ai-match' as Tab,      label: 'AI Match',        short: 'AI Match', icon: Sparkles },
          ] as const).map(t => {
            const active = tab === t.key
            const isAi = t.key === 'ai-match'
            return (
              <button
                key={t.key}
                onClick={() => handleTabClick(t.key)}
                className={`flex items-center justify-center gap-1.5 sm:px-5 rounded-lg sm:text-sm font-semibold whitespace-nowrap transition-all ${compact ? 'px-1 py-2.5 sm:py-2 text-xs' : 'px-3 py-2.5 text-sm'}`}
                aria-label={t.label}
                style={{
                  backgroundColor: active
                    ? (isAi ? ACCENT : ACCENT)
                    : (isAi ? '#f973160f' : 'transparent'),
                  color: active ? ON_ACCENT : (isAi ? ACCENT : '#a0a0a0'),
                  border: isAi && !active ? '1px solid #f9731633' : '1px solid transparent',
                }}
              >
                {t.icon && <t.icon size={13} className={compact ? 'hidden sm:block' : undefined} />}
                {/* One row on phones once there is a report */}
                {compact ? <><span className="sm:hidden">{t.short}</span><span className="hidden sm:inline">{t.label}</span></> : t.label}
              </button>
            )
          })}
        </div>

        <ViewSwap viewKey={tab} depth={TAB_ORDER.indexOf(tab)} direction={navDir}>
        {tab === 'search' && (
          <div className="flex flex-col">
            {/* Search panel */}
            {/* On phones a report uses the full width, without the panel around it */}
            <div className={`sm:rounded-2xl sm:p-6 sm:border sm:border-[#2a2a2a] sm:bg-[#1a1a1a] ${compact ? '' : 'rounded-2xl p-4 border border-[#2a2a2a] bg-[#1a1a1a]'}`}>
              {!compact && <>
                <h2 className="text-white font-bold mb-1">Search an address</h2>
                <p style={{ color: '#a0a0a0' }} className="text-xs mb-6">
                  Enter any <AddressKind /> to get real air quality and amenity scores
                </p>
              </>}
              <AddressSearch
                onAdd={addToCompare}
                compareCount={compared.length}
                userId={userId}
                initialAddress={targetAddress ?? neighborhoodSearchAddress}
                initialRadius={initialRadius}
                onBack={targetAddress ? () => navigate('ai-match', -1) : undefined}
                onCompactChange={setReportShown}
              />
            </div>

            {/* Comparison panel: grows into place and fades in */}
            <Expand>
            {compared.length > 0 && (
              <StaggerItem className="pt-8">
              <div
                className="rounded-2xl p-4 sm:p-6"
                style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
              >
                <div className="flex items-center justify-between mb-6">
                  <div>
                    <h2 className="text-white font-bold mb-1">
                      Comparison{' '}
                      <span style={{ color: '#a0a0a0' }} className="font-normal text-sm">
                        ({compared.length}/3)
                      </span>
                    </h2>
                    <p style={{ color: '#a0a0a0' }} className="text-xs">
                      Side-by-side breakdown of searched addresses
                    </p>
                  </div>
                  <button
                    onClick={() => setCompared([])}
                    className="text-xs px-3 py-1.5 rounded-lg transition-colors"
                    style={{ color: '#a0a0a0', backgroundColor: '#2a2a2a' }}
                  >
                    Clear all
                  </button>
                </div>
                <AddressCompare addresses={compared} onRemove={removeFromCompare} />
              </div>
              </StaggerItem>
            )}
            </Expand>
          </div>
        )}

        {tab === 'neighborhoods' && (
          <div
            className="rounded-2xl p-4 sm:p-6"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            {!targetNeighborhood && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
                  <h2 className="text-white font-bold">Areas</h2>
                  {us && (
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl" style={{ backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }} role="radiogroup" aria-label="Country">
                      {([['CH', 'Switzerland'], ['US', 'United States']] as const).map(([c, label]) => (
                        <button
                          key={c}
                          type="button"
                          role="radio"
                          aria-checked={areaView === c}
                          onClick={() => setAreaCountry(c)}
                          className="h-8 px-3 sm:px-4 rounded-lg text-xs sm:text-sm font-semibold transition-colors"
                          style={areaView === c ? { backgroundColor: ACCENT, color: ON_ACCENT } : { color: '#a0a0a0' }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p style={{ color: '#a0a0a0' }} className="text-xs mb-6">
                  {areaView === 'US'
                    ? 'Pick a state, then any city, town, neighborhood or ZIP code in it.'
                    : 'Adjust the sliders to rank areas based on what matters to you. Rankings cover Switzerland.'}
                </p>
              </>
            )}
            {/* Switzerland: ranked areas (unchanged). US: state, then an area in it */}
            <ViewSwap viewKey={areaView} depth={areaView === 'US' ? 1 : 0}>
              {areaView === 'US' ? (
                <UsAreaFinder userId={userId} />
              ) : (
                <NeighborhoodFinder
                  key={targetNeighborhood ?? '__list__'}
                  userId={userId}
                  initialNeighborhoodName={targetNeighborhood}
                  onBack={neighborhoodNavSource ? () => navigate(neighborhoodNavSource === 'ai-match' ? 'ai-match' : 'saved', -1) : undefined}
                  backLabel={neighborhoodNavSource === 'ai-match' ? 'Back to AI Match results' : neighborhoodNavSource === 'saved' ? 'Back to saved addresses' : undefined}
                  onViewAddress={handleViewAddressFromNeighborhood}
                />
              )}
            </ViewSwap>
          </div>
        )}

        {tab === 'saved' && (
          <div
            className="rounded-2xl p-4 sm:p-6"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            <h2 className="text-white font-bold mb-1">Saved Addresses</h2>
            <p style={{ color: '#a0a0a0' }} className="text-xs mb-6">
              Addresses you&apos;ve saved, with their last-fetched metrics
            </p>
            {userId
              ? <>
                  <SavedAddresses onViewNeighborhood={handleViewNeighborhoodFromSaved} />
                  <SharedLinks />
                </>
              : <GuestFeaturePanel feature="saved_tab" next="/dashboard?tab=saved" />}
          </div>
        )}

        {tab === 'ai-match' && (
          <div
            className="rounded-2xl p-4 sm:p-6"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
          >
            {!userId ? <GuestFeaturePanel feature="ai_match" next="/dashboard?tab=ai-match" /> : <AiMatch
              description={aiDescription}
              response={aiResponse}
              listingsState={aiListingsState}
              onDescriptionChange={setAiDescription}
              onResponseChange={setAiResponse}
              onListingsChange={setAiListingsState}
              onViewNeighborhood={handleViewNeighborhood}
              onViewAddress={handleViewAddress}
            />}
          </div>
        )}
        </ViewSwap>
      </div>

      {userId && <FeedbackButton userId={userId} page={`/dashboard?tab=${tab}`} />}
      <ToastHost />
    </div>
    </SignupPromptProvider>
  )
}

const AI_MATCH_EXAMPLES = [
  'Quiet, green and close to good schools, under CHF 2,500 a month',
  'Walkable, lively, near a train station, clean air',
]
const AI_MATCH_US_EXAMPLE = 'Safe family neighbourhood in the US with low state income tax'

/**
 * The AI Match and Saved Addresses tabs for guests: what the feature does,
 * then the sign-up buttons (the same as the sign-up prompt's).
 */
function GuestFeaturePanel({ feature, next }: { feature: 'ai_match' | 'saved_tab'; next: string }) {
  const { us } = useFeatureFlags()
  useEffect(() => { capture('signup_prompt_shown', { feature }) }, [feature])
  const copy = PROMPT_COPY[feature]
  return (
    <div className="flex flex-col gap-5 max-w-xl">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: '#f973161a', color: ACCENT }}>
          <copy.icon size={17} />
        </span>
        <div>
          <h2 className="text-white font-bold">{feature === 'ai_match' ? 'Describe your ideal area' : 'Nothing saved yet'}</h2>
          <p className="text-sm mt-1 leading-relaxed" style={{ color: '#a0a0a0' }}>{copy.body}</p>
        </div>
      </div>
      {feature === 'ai_match' ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: MUTED }}>For example</p>
          {[...AI_MATCH_EXAMPLES, ...(us ? [AI_MATCH_US_EXAMPLE] : [])].map(ex => (
            <p key={ex} className="text-sm rounded-xl px-4 py-2.5" style={{ backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a', color: '#e0e0e0' }}>&ldquo;{ex}&rdquo;</p>
          ))}
          <p className="text-xs" style={{ color: '#a0a0a0' }}>It matches your words against our own estimates for Swiss areas{us && ' and public data for US areas'}, and explains each pick.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm" style={{ color: '#a0a0a0' }}>
          <li>· Keep addresses and areas you&apos;re considering in one place</li>
          <li>· Refresh their data any time, and compare them side by side</li>
          <li>· Get an email when construction starts near a saved Swiss address</li>
        </ul>
      )}
      <SignupButtons feature={feature} next={next} />
    </div>
  )
}

// Household budget inputs are shared by every tab (results, Compare, AI Match)
export default function DashboardPage() {
  return (
    <HouseholdProvider>
      <Dashboard />
    </HouseholdProvider>
  )
}
