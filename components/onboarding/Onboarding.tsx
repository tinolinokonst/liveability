"use client"

// /start: which address, what matters most, who's moving, then the report.
//
// The report starts loading as soon as the address is found and is picked up
// by Address Search (lib/reportPreload.ts), so the questions fill time the
// visitor would have spent waiting. Both questions can be skipped, and each
// changes something: priorities order the report (lib/priorities.ts), the
// household fills in the Monthly Budget (HouseholdContext).

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  ArrowRight, Bus, Footprints, GraduationCap, Heart, Shield, ShoppingCart, Sun, Trees, TriangleAlert, Volume2, Wallet, Wind,
  type LucideIcon,
} from 'lucide-react'
import { useFeatureFlags } from '@/components/FeatureFlags'
import { DEFAULT_HOUSEHOLD, HouseholdProvider, useHousehold } from '@/components/HouseholdContext'
import SuggestionList from '@/components/SuggestionList'
import { ViewSwap } from '@/components/motion'
import { useVisitorCountry } from '@/components/VisitorCountry'
import { isValidAddress } from '@/lib/addressInput'
import { capture, SENSITIVE_BLOCK, type OnboardingStep } from '@/lib/analytics'
import { countryOf } from '@/lib/country'
import { geocodeAddress } from '@/lib/geocoding'
import { authHref, dashboardPath, GuestLimitError } from '@/lib/guest'
import { captureIfNewAccount } from '@/lib/newAccount'
import { MAX_PRIORITIES, setPriorities, SWISS_ONLY, type Priority } from '@/lib/priorities'
import { startReportPreload } from '@/lib/reportPreload'
import { createClient } from '@/lib/supabase'
import { usePlaceSuggestions, type PlaceSuggestion } from '@/lib/usePlaceSuggestions'
import Scene, { Person, type ScenePeople } from './Scene'
import styles from './onboarding.module.css'

/** Address Search's own default, so the preloaded report is the one it asks for */
const RADIUS = 800

const TILES: { key: Priority; label: string; icon: LucideIcon }[] = [
  { key: 'quiet', label: 'Quiet', icon: Volume2 },
  { key: 'air', label: 'Clean air', icon: Wind },
  { key: 'sun', label: 'Sunlight', icon: Sun },
  { key: 'transit', label: 'Transit', icon: Bus },
  { key: 'walk', label: 'Walkability', icon: Footprints },
  { key: 'grocery', label: 'Groceries', icon: ShoppingCart },
  { key: 'school', label: 'Schools', icon: GraduationCap },
  { key: 'safety', label: 'Safety', icon: Shield },
  { key: 'hazards', label: 'Hazards', icon: TriangleAlert },
  { key: 'cost', label: 'Monthly cost', icon: Wallet },
  { key: 'green', label: 'Green space', icon: Trees },
  { key: 'healthcare', label: 'Healthcare', icon: Heart },
]

type Country = 'CH' | 'US'
/** Where they're heading: an address, or (no address yet) the Areas tab */
type Target = { kind: 'address'; address: string; country: Country } | { kind: 'area'; country: Country }

const STEPS: OnboardingStep[] = ['address', 'priorities', 'household']

export default function Onboarding() {
  return (
    <HouseholdProvider>
      <Steps />
    </HouseholdProvider>
  )
}

function Steps() {
  const router = useRouter()
  const { us, radon } = useFeatureFlags()
  const { setHousehold } = useHousehold()
  const [step, setStep] = useState<OnboardingStep>('address')
  const [target, setTarget] = useState<Target | null>(null)
  const [address, setAddress] = useState('')
  /** The field holds something that looks like an address: the house is built */
  const [plausible, setPlausible] = useState(false)
  const [picks, setPicks] = useState<Priority[]>([])
  const [people, setPeople] = useState<ScenePeople | null>(null)
  const [report, setReport] = useState<'none' | 'loading' | 'ready'>('none')
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const loadId = useRef(0)
  const leaving = useRef(false)

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    if (q.get('confirmed') === '1') capture('email_confirmed')
    if (window.location.search) window.history.replaceState(null, '', '/start')
    createClient().auth.getSession().then(({ data }) => {
      setSignedIn(!!data.session)
      if (q.get('via') === 'google') captureIfNewAccount(data.session?.user)
    })
    router.prefetch('/dashboard')
  }, [router])

  useEffect(() => { capture('onboarding_step_viewed', { step }) }, [step])

  function go(next: OnboardingStep) {
    setStep(next)
    window.scrollTo(0, 0)
  }

  /** Resolves to an error to show, or null once the next step is on its way */
  async function submitAddress(text: string): Promise<ReactNode | null> {
    let location
    try {
      location = await geocodeAddress(text)
    } catch (err) {
      if (err instanceof GuestLimitError) {
        return <>You&apos;ve reached the guest limit. <Link href={authHref('signup', '/start', 'rate_limit')}>Create a free account</Link> to keep searching.</>
      }
      return 'We couldn’t look that up just now. Please try again.'
    }
    if (!location) return us ? 'We couldn’t find that address. Try a more complete Swiss or US one.' : 'We couldn’t find that address. Try a more complete Swiss one.'

    const country: Country = countryOf(location) === 'US' ? 'US' : 'CH'
    setAddress(text)
    chooseTarget({ kind: 'address', address: text, country })
    const id = ++loadId.current
    setReport('loading')
    startReportPreload(text, location, RADIUS, { radon }).done
      .then(ok => { if (ok && id === loadId.current) setReport('ready') })
    return null
  }

  function chooseTarget(t: Target) {
    if (t.kind === 'area') { loadId.current++; setReport('none') }
    setTarget(t)
    if (t.country === 'US') setPicks(p => p.filter(k => !SWISS_ONLY.includes(k)))
    go('priorities')
  }

  function finish(household: ScenePeople | null) {
    if (!target || leaving.current) return
    leaving.current = true
    setPriorities(picks)
    // Skipped: leave whatever the budget already has
    if (household) setHousehold({ adults: household.adults, children: household.children, ...(household.adults < 2 && { status: DEFAULT_HOUSEHOLD.status }) })
    capture('onboarding_completed', { route: target.kind, skipped_priorities: !picks.length, skipped_household: !household })
    router.push(target.kind === 'address'
      ? dashboardPath({ tab: 'search', address: target.address, radius: RADIUS, first: picks })
      : dashboardPath({ tab: 'neighborhoods', areaCountry: target.country, first: picks }))
  }

  const n = STEPS.indexOf(step) + 1
  const progress = (
    <div className={styles.progress}>
      <div className={styles.bars} aria-hidden="true">{STEPS.map((s, i) => <i key={s} className={i < n ? styles.done : undefined} />)}</div>
      Step {n} of {STEPS.length}
    </div>
  )

  return (
    <div className={styles.app}>
      <div className={styles.side}>
        <header className={styles.top}>
          <Link href="/" className={styles.brand}>Liveability</Link>
          <div className={styles.acts}>
            {signedIn === false && <>
              <Link href="/auth" className={styles.text}>Log in</Link>
              <Link href={authHref('signup', '/start')} className={styles.small}>Sign up</Link>
            </>}
            {signedIn && <Link href="/dashboard" className={styles.text}>Dashboard</Link>}
          </div>
        </header>

        <div className={styles.stage}>
          <ViewSwap viewKey={step} depth={n} className="w-full max-w-[520px] max-[820px]:max-w-[640px]">
            {step === 'address' && (
              <AddressStep
                progress={progress}
                initial={address}
                us={us}
                guest={signedIn === false}
                onPlausible={setPlausible}
                onSubmit={submitAddress}
                onArea={country => chooseTarget({ kind: 'area', country })}
              />
            )}
            {step === 'priorities' && (
              <PrioritiesStep
                progress={progress}
                country={target?.country ?? 'CH'}
                area={target?.kind === 'area'}
                picks={picks}
                onChange={setPicks}
                onNext={() => go('household')}
                onSkip={() => { setPicks([]); go('household') }}
                onBack={() => go('address')}
              />
            )}
            {step === 'household' && (
              <HouseholdStep progress={progress} people={people} onChange={setPeople} onDone={finish} onBack={() => go('priorities')} />
            )}
          </ViewSwap>
        </div>

        {step !== 'address' && report !== 'none' && (
          <div className={styles.load} role="status">
            <span className={`${styles.spin} ${report === 'ready' ? styles.ready : ''}`} aria-hidden="true" />
            {report === 'ready' ? 'Your report is ready' : 'Your report is loading while you answer'}
          </div>
        )}
      </div>
      <div className={styles.sceneSlot}>
        <Scene
          built={step === 'address' ? plausible : true}
          priorities={picks}
          people={people}
          label={step !== 'address' && target ? (target.kind === 'address' ? target.address : target.country === 'US' ? 'United States' : 'Switzerland') : undefined}
        />
      </div>
    </div>
  )
}

/** Moves focus to a step's heading when it comes on screen, so it's read out and Tab starts there */
function StepHeading({ children, focus = true }: { children: ReactNode; focus?: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => { if (focus) ref.current?.focus({ preventScroll: true }) }, [focus])
  return <h1 ref={ref} tabIndex={-1}>{children}</h1>
}

// ─── 1 · address ─────────────────────────────────────────────────────────────

function AddressStep({ progress, initial, us, guest, onPlausible, onSubmit, onArea }: {
  progress: ReactNode
  initial: string
  us: boolean
  guest: boolean
  onPlausible: (yes: boolean) => void
  onSubmit: (address: string) => Promise<ReactNode | null>
  onArea: (country: Country) => void
}) {
  const visitorCountry = useVisitorCountry()
  const [query, setQuery] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ReactNode>(null)
  const [countries, setCountries] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  /** A picked suggestion is a real place: skip the street-and-number check */
  const picked = useRef(false)
  const alive = useRef(true)

  const listId = useId()
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const { suggestions, resolve } = usePlaceSuggestions(typed, { regionCodes: us ? ['ch', 'us'] : ['ch'], minLength: 3 })
  const showList = open && suggestions.length > 0
  useEffect(() => { setActive(-1) }, [suggestions])

  useEffect(() => {
    alive.current = true
    // Not on touch: it would open the keyboard over the page before it's been read
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true })
    return () => { alive.current = false }
  }, [])

  function change(text: string, isPick = false) {
    setQuery(text)
    setError(null)
    picked.current = isPick
    onPlausible(isPick || isValidAddress(text, us))
  }

  async function submit(text: string) {
    const address = text.trim()
    if (busy) return
    if (!picked.current && !isValidAddress(address, us)) {
      setError(us ? 'Add a street, number and city, like “Bahnhofstrasse 1, Zürich” or “350 5th Ave, New York”.' : 'Add a street, number and city, like “Bahnhofstrasse 1, Zürich”.')
      capture('search_validation_failed')
      input.current?.focus()
      return
    }
    setBusy(true)
    setError(null)
    const problem = await onSubmit(address)
    if (!alive.current) return
    setBusy(false)
    if (problem) setError(problem)
  }

  async function pick(s: PlaceSuggestion) {
    setOpen(false)
    setTyped('')
    change(s.text, true)
    setBusy(true)
    const address = await resolve(s)
    setBusy(false)
    change(address, true)
    submit(address)
  }

  if (countries) {
    const order: Country[] = visitorCountry === 'US' ? ['US', 'CH'] : ['CH', 'US']
    return (
      <div>
        {progress}
        <StepHeading>Which country are you moving to?</StepHeading>
        <p className={styles.lead}>We&apos;ll show you areas to explore there.</p>
        <div className={styles.countries}>
          {order.map(c => <button key={c} type="button" onClick={() => onArea(c)}>{c === 'CH' ? 'Switzerland' : 'United States'}</button>)}
        </div>
        <button type="button" className={styles.link} onClick={() => setCountries(false)}>I have an exact address</button>
      </div>
    )
  }

  return (
    <div>
      {progress}
      <StepHeading focus={false}>Which address are you considering?</StepHeading>
      <p className={styles.lead}>We&apos;ll check it against official sources.{guest && ' No account needed.'}</p>
      <form noValidate onSubmit={e => { e.preventDefault(); setOpen(false); setTyped(''); submit(query) }}>
        <div className={styles.fieldWrap}>
          <div className={styles.field}>
            <input
              ref={input}
              type="text"
              role="combobox"
              aria-label="Address"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
              aria-invalid={!!error || undefined}
              aria-describedby={`${listId}-error`}
              value={query}
              placeholder="Street, number and city"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={e => { change(e.target.value); setTyped(e.target.value); setOpen(true) }}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 120)}
              onKeyDown={e => {
                if (e.key === 'ArrowDown' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i + 1) % suggestions.length) }
                else if (e.key === 'ArrowUp' && suggestions.length) { e.preventDefault(); setOpen(true); setActive(i => (i <= 0 ? suggestions.length - 1 : i - 1)) }
                else if (e.key === 'Escape') setOpen(false)
                else if (e.key === 'Enter' && showList && suggestions[active]) { e.preventDefault(); pick(suggestions[active]) }
              }}
            />
            <button type="submit" className={styles.go} disabled={busy} aria-label={busy ? 'Finding the address' : 'Continue'}>
              {busy ? <span className={styles.spin} /> : <ArrowRight size={24} />}
            </button>
          </div>
          <SuggestionList id={listId} show={showList} suggestions={suggestions} active={active} onPick={pick} onHover={setActive} />
        </div>
        <p id={`${listId}-error`} className={styles.error} role="alert">{error}</p>
      </form>
      <div className={styles.examples}>
        Try {['Bahnhofstrasse 1, Zürich', ...(us ? ['350 5th Ave, New York'] : [])].map(a => (
          <button key={a} type="button" onClick={() => { change(a); setTyped(''); input.current?.focus() }}>{a}</button>
        ))}
      </div>
      <button type="button" className={styles.link} onClick={() => { if (!us) return onArea('CH'); setCountries(true); window.scrollTo(0, 0) }}>I don&apos;t have an address yet</button>
      {guest && (
        <p className={styles.join}>Want to save what you find? <Link href={authHref('signup', '/start')}>Create a free account</Link></p>
      )}
    </div>
  )
}

// ─── 2 · priorities ──────────────────────────────────────────────────────────

function PrioritiesStep({ progress, country, area, picks, onChange, onNext, onSkip, onBack }: {
  progress: ReactNode
  country: Country
  area: boolean
  picks: Priority[]
  onChange: (p: Priority[]) => void
  onNext: () => void
  onSkip: () => void
  onBack: () => void
}) {
  const full = picks.length === MAX_PRIORITIES
  const tiles = TILES.filter(t => country === 'CH' || !SWISS_ONLY.includes(t.key))

  function toggle(key: Priority) {
    if (picks.includes(key)) onChange(picks.filter(k => k !== key))
    else if (!full) onChange([...picks, key])
  }

  return (
    <div>
      {progress}
      <StepHeading>Pick three things that matter most</StepHeading>
      <p className={styles.lead}>{area ? 'They’ll come first in every report you open.' : 'They’ll come first in your report. Everything else is still there.'}</p>
      <div className={`${styles.tiles} ${full ? styles.full : ''}`} role="group" aria-label="Priorities">
        {tiles.map(t => {
          const i = picks.indexOf(t.key)
          return (
            <button key={t.key} type="button" className={styles.tile} aria-pressed={i >= 0} onClick={() => toggle(t.key)}>
              <t.icon size={24} aria-hidden="true" />
              <span>{t.label}</span>
              <b aria-hidden="true">{i >= 0 ? i + 1 : ''}</b>
            </button>
          )
        })}
      </div>
      <p className={styles.note} role="status">
        {full ? 'That’s three. Tap one to swap it.' : picks.length ? `${MAX_PRIORITIES - picks.length} more, if you like.` : ''}
      </p>
      <div className={`${styles.row} ${styles.sticky}`} style={{ marginTop: 8 }}>
        <button type="button" className={styles.main} disabled={!picks.length} onClick={onNext}>Continue</button>
        <button type="button" className={styles.text} onClick={onBack}>Back</button>
        <button type="button" className={styles.text} onClick={onSkip}>Skip</button>
      </div>
    </div>
  )
}

// ─── 3 · household ───────────────────────────────────────────────────────────

const PORTRAITS = {
  one: { bg: '#9a3412', people: [[60, 120, 1.5, '#262626', '#fdba74']] },
  two: { bg: '#1e3a8a', people: [[38, 120, 1.12, '#7c2d12', '#f97316'], [84, 120, 1.12, '#262626', '#93c5fd']] },
  kids: { bg: '#166534', people: [[30, 120, 1.05, '#57534e', '#ffffff'], [92, 120, 1.05, '#7c2d12', '#f97316'], [61, 122, 0.78, '#262626', '#fde047']] },
} as const

function HouseholdStep({ progress, people, onChange, onDone, onBack }: {
  progress: ReactNode
  people: ScenePeople | null
  onChange: (p: ScenePeople | null) => void
  onDone: (p: ScenePeople | null) => void
  onBack: () => void
}) {
  const kids = !!people && people.children > 0
  const kind = !people ? null : kids ? 'kids' : people.adults > 1 ? 'two' : 'one'

  return (
    // Left out of session replays: the household never leaves the browser that way
    <div className={SENSITIVE_BLOCK}>
      {progress}
      <StepHeading>Who&apos;s moving?</StepHeading>
      <p className={styles.lead}>This sets up your monthly budget. You can change it at any time.</p>
      <div className={styles.who} role="group" aria-label="Household">
        {([['one', 'Just me', { adults: 1, children: 0 }], ['two', 'Two of us', { adults: 2, children: 0 }], ['kids', 'With kids', { adults: 2, children: 1 }]] as const).map(([key, label, value]) => (
          <button key={key} type="button" aria-pressed={kind === key} onClick={() => onChange(key === 'kids' && kids ? people : value)}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <rect width="120" height="120" fill={PORTRAITS[key].bg} />
              {PORTRAITS[key].people.map(([x, y, scale, hair, shirt]) => <Person key={x} x={x} y={y} scale={scale} hair={hair} shirt={shirt} />)}
            </svg>
            {label}
          </button>
        ))}
      </div>
      {kids && (
        <div className={styles.counts}>
          <Count legend="Adults" values={[1, 2]} value={people.adults} onChange={adults => onChange({ ...people, adults })} />
          <Count legend="Children" values={[1, 2, 3, 4]} value={people.children} onChange={children => onChange({ ...people, children })} />
        </div>
      )}
      <div className={`${styles.row} ${styles.sticky}`}>
        <button type="button" className={styles.main} disabled={!people} onClick={() => onDone(people)}>Show my results</button>
        <button type="button" className={styles.text} onClick={onBack}>Back</button>
        <button type="button" className={styles.text} onClick={() => { onChange(null); onDone(null) }}>Skip</button>
      </div>
    </div>
  )
}

function Count({ legend, values, value, onChange }: { legend: string; values: number[]; value: number; onChange: (n: number) => void }) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      <div>{values.map(n => <button key={n} type="button" aria-pressed={n === value} onClick={() => onChange(n)}>{n}</button>)}</div>
    </fieldset>
  )
}
