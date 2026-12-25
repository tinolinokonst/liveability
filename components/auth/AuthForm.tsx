"use client"

import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Check } from 'lucide-react'
import { ExampleScene } from '@/components/onboarding/Scene'
import styles from '@/components/onboarding/onboarding.module.css'
import { useFeatureFlags, useStartHref } from '@/components/FeatureFlags'
import { ViewSwap } from '@/components/motion'
import { capture, SENSITIVE_TEXT } from '@/lib/analytics'
import type { AuthOptions } from '@/lib/authOptions'
import { withParam } from '@/lib/guest'
import { captureIfNewAccount } from '@/lib/newAccount'
import { authCallbackUrl, safeNextPath } from '@/lib/site'
import { createClient } from '@/lib/supabase'

// Reasons the /auth/callback route can bounce someone back here. Mapped to
// readable copy so a failed confirmation link never fails silently.
// Shared by confirmation and password-reset links, so the copy stays neutral.
const CALLBACK_ERRORS: Record<string, string> = {
  link_expired:
    'That email link has expired or was already used. Request a fresh one below.',
  link_invalid:
    'That email link was invalid. Request a fresh one below.',
  server_error:
    'We could not complete sign-in because of a server problem. Please try again shortly.',
}

type Mode = 'login' | 'signup' | 'forgot'
/** After an email has gone out: a link to click, or a code to type */
type Sent = 'reset-sent' | 'check-email' | 'code'
type View = Mode | Sent

// Slide direction between views: deeper slides in from the right, back from the left
const VIEW_DEPTH: Record<View, number> = { login: 0, signup: 1, forgot: 1, 'reset-sent': 2, 'check-email': 2, code: 2 }

const CODE_LENGTH = 6

function initialMode(param: string | null): Mode {
  return param === 'signup' || param === 'forgot' ? param : 'login'
}

/** Supabase's own messages are fine to show, except the browser's bare network error */
function readable(error: { message: string; name?: string }): string {
  return error.name === 'AuthRetryableFetchError'
    ? 'We couldn’t reach the server. Check your connection and try again.'
    : error.message
}

function heading(mode: Mode, fromFeature: string | null): { title: string; lead: string } {
  if (mode === 'forgot') return { title: 'Reset your password', lead: 'Enter your account email and we’ll send you a link to set a new one.' }
  if (mode === 'login') return { title: 'Welcome back', lead: 'Log in to see your saved addresses.' }
  if (fromFeature === 'save') return { title: 'Save it to your free account', lead: 'Come back to it and compare it with other places.' }
  return { title: 'Create your free account', lead: 'Searching stays free without one. An account lets you:' }
}

function AuthScreen({ options }: { options: AuthOptions }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { us } = useFeatureFlags()
  const startHref = useStartHref()
  const [mode, setMode] = useState<Mode>(() => initialMode(searchParams.get('mode')))
  /** With email codes on, a password is still there for accounts that have one */
  const [usePassword, setUsePassword] = useState(!options.emailCode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(() => {
    const reason = searchParams.get('error')
    if (!reason) return null
    return CALLBACK_ERRORS[reason] ?? 'We could not complete sign-in. Please try again.'
  })
  const [sent, setSent] = useState<Sent | null>(null)
  const view: View = sent ?? mode
  // Where to go once signed in (validated: same-site paths only), and which
  // sign-up prompt sent them here, for analytics. A new account with nowhere
  // to return to starts at the beginning.
  const asked = safeNextPath(searchParams.get('next'))
  const next = asked ?? (mode === 'signup' ? startHref : '/dashboard')
  const fromFeature = searchParams.get('from')
  // Signing in finishes with its own navigation; the redirect below is for
  // someone who arrives already signed in
  const nextOnArrival = useRef(next)

  useEffect(() => {
    capture('auth_page_viewed', { mode: initialMode(searchParams.get('mode')), from_feature: fromFeature })
    // Once per visit to the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    createClient().auth.getSession().then(({ data }) => {
      if (data.session) router.replace(nextOnArrival.current)
    })
  }, [router])

  function goTo(m: Mode) {
    setMode(m)
    setSent(null)
    setError(null)
  }

  async function sendCode(): Promise<boolean> {
    const { error } = await createClient().auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: authCallbackUrl(withParam(next, 'confirmed', '1')) },
    })
    if (error) setError(readable(error))
    return !error
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    const supabase = createClient()

    if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        // The callback exchanges the recovery code for a session, then forwards
        // to /auth/reset where the new password is set.
        redirectTo: authCallbackUrl('/auth/reset'),
      })
      // Same confirmation whether or not the address has an account, so this
      // form can't be used to discover which emails are registered.
      if (error) setError(readable(error))
      else setSent('reset-sent')
    } else if (!usePassword) {
      if (await sendCode()) setSent('code')
    } else if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) setError(readable(error))
      else router.push(next)
    } else if (password.length < 8) {
      setError('Password must be at least 8 characters.')
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        // Send the confirmation link to the callback route, which exchanges the
        // one-time code for a session. Without this Supabase falls back to the
        // site root, where nothing consumes the code. It then forwards to
        // `next` (back to what they were doing), flagged as a confirmation.
        options: { emailRedirectTo: authCallbackUrl(withParam(next, 'confirmed', '1')) },
      })
      if (error) {
        setError(readable(error))
      } else {
        capture('signup_completed', { from_feature: fromFeature })
        // Projects without email confirmation sign the user in straight away
        if (data.session) router.push(next)
        else setSent('check-email')
      }
    }

    setLoading(false)
  }

  async function verifyCode(token: string) {
    setLoading(true)
    setError(null)
    const { data, error } = await createClient().auth.verifyOtp({ email, token, type: 'email' })
    if (error) {
      setError('That code didn’t work. Check it, or send a new one.')
      setLoading(false)
      return
    }
    captureIfNewAccount(data.user, fromFeature)
    router.push(next)
  }

  async function google() {
    setError(null)
    const { error } = await createClient().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: authCallbackUrl(withParam(next, 'via', 'google')) },
    })
    if (error) setError(readable(error))
  }

  const { title, lead } = heading(mode, fromFeature)
  const errorLine = <p className={styles.error} role="alert">{error}</p>
  const submitLabel = mode === 'forgot' ? 'Send reset link' : !usePassword ? 'Email me a code' : mode === 'login' ? 'Log in' : 'Create account'

  return (
    <div className={styles.app}>
      <div className={styles.side}>
        <header className={styles.top}>
          <Link href="/" className={styles.brand}>Liveability</Link>
        </header>
        <div className={styles.stage}>
          <ViewSwap viewKey={view} depth={VIEW_DEPTH[view]} className="w-full max-w-[520px] max-[820px]:max-w-[640px]">
            {sent === 'code' ? (
              <CodeEntry email={email} busy={loading} error={errorLine} onComplete={verifyCode} onResend={sendCode} onBack={() => goTo(mode)} />
            ) : sent ? (
              <div role="status">
                <h1>{sent === 'reset-sent' ? 'Check your inbox' : 'Confirm your email'}</h1>
                <p className={`${styles.lead} ${SENSITIVE_TEXT}`}>{email}</p>
                <p className={styles.sent}>
                  {sent === 'reset-sent'
                    ? 'If an account exists for that email, a password reset link is on its way. Open it in this browser.'
                    : 'Check your email to confirm your account. The link will sign you in.'}
                </p>
                <button type="button" className={`${styles.text} ${styles.under}`} onClick={() => goTo('login')}>Back to log in</button>
              </div>
            ) : (
              <div>
                <h1>{title}</h1>
                <p className={styles.lead}>{lead}</p>
                {mode === 'signup' && fromFeature !== 'save' && (
                  <ul className={styles.gains}>
                    {['Save the addresses you’re considering', 'Compare up to four side by side', 'Get emails on nearby building permits (Switzerland)'].map(t => (
                      <li key={t}><Check size={18} aria-hidden="true" />{t}</li>
                    ))}
                  </ul>
                )}
                {options.google && mode !== 'forgot' && (
                  <>
                    <button type="button" className={styles.google} onClick={google}><GoogleMark />Continue with Google</button>
                    <div className={styles.or}>or</div>
                  </>
                )}
                <form onSubmit={handleSubmit} className={styles.form}>
                  <div>
                    <div className={styles.labelRow}><label htmlFor="auth-email">Email</label></div>
                    <input
                      id="auth-email" className={styles.input} type="email" autoComplete="email" required
                      value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"
                    />
                  </div>
                  {mode !== 'forgot' && usePassword && (
                    <div>
                      <div className={styles.labelRow}>
                        <label htmlFor="auth-password">Password</label>
                        {mode === 'login' && <button type="button" onClick={() => goTo('forgot')}>Forgot password?</button>}
                      </div>
                      <input
                        id="auth-password" className={styles.input} type="password" required minLength={8}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        value={password} onChange={e => setPassword(e.target.value)} placeholder={mode === 'login' ? 'Your password' : 'At least 8 characters'}
                      />
                    </div>
                  )}
                  <button type="submit" className={`${styles.main} ${styles.wide}`} disabled={loading}>{loading ? 'One moment…' : submitLabel}</button>
                </form>
                {error && errorLine}
                {mode === 'forgot' ? (
                  <button type="button" className={`${styles.text} ${styles.under}`} onClick={() => goTo('login')}>Back to log in</button>
                ) : (
                  <>
                    <p className={styles.swap}>
                      {mode === 'login' ? 'New here? ' : 'Already have an account? '}
                      <button type="button" onClick={() => goTo(mode === 'login' ? 'signup' : 'login')}>{mode === 'login' ? 'Sign up' : 'Log in'}</button>
                    </p>
                    {options.emailCode && mode === 'login' && (
                      <p className={styles.swap}>
                        <button type="button" onClick={() => { setUsePassword(p => !p); setError(null) }}>{usePassword ? 'Email me a code instead' : 'Use my password instead'}</button>
                      </p>
                    )}
                    {/* From a prompt: back to what they were looking at */}
                    <Link href={asked ?? startHref} className={`${styles.text} ${styles.under}`}>Continue without an account</Link>
                  </>
                )}
              </div>
            )}
          </ViewSwap>
        </div>
      </div>
      <div className={styles.sceneSlot}><ExampleScene us={us} /></div>
    </div>
  )
}

/** Six boxes for the emailed code. Typing moves along, and a paste fills them all. */
function CodeEntry({ email, busy, error, onComplete, onResend, onBack }: {
  email: string
  busy: boolean
  error: React.ReactNode
  onComplete: (code: string) => void
  onResend: () => Promise<boolean>
  onBack: () => void
}) {
  const [digits, setDigits] = useState<string[]>(() => Array(CODE_LENGTH).fill(''))
  const [resent, setResent] = useState(false)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => { boxes.current[0]?.focus() }, [])

  function fill(i: number, raw: string) {
    // A filled box that's typed in again holds both characters: keep the new one
    const typed = raw.replace(/\D/g, '')
    const chars = typed.length === 2 && digits[i] ? typed.replace(digits[i], '') || typed[1] : typed
    const next = [...digits]
    if (!chars) next[i] = ''
    else [...chars].slice(0, CODE_LENGTH - i).forEach((c, k) => { next[i + k] = c })
    setDigits(next)
    if (!chars) return
    boxes.current[Math.min(CODE_LENGTH - 1, i + chars.length)]?.focus()
    if (next.every(Boolean)) onComplete(next.join(''))
  }

  return (
    <div>
      <h1>Enter your code</h1>
      <p className={styles.lead}>We sent six digits to <span className={SENSITIVE_TEXT}>{email}</span>. You can also use the link in the email.</p>
      <div className={styles.code} role="group" aria-label="Six-digit code">
        {digits.map((d, i) => (
          <input
            key={i}
            ref={el => { boxes.current[i] = el }}
            value={d}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            aria-label={`Digit ${i + 1}`}
            disabled={busy}
            onChange={e => fill(i, e.target.value)}
            onKeyDown={e => { if (e.key === 'Backspace' && !digits[i] && i) boxes.current[i - 1]?.focus() }}
          />
        ))}
      </div>
      {error}
      <p className={styles.swap}>
        {resent ? 'A new code is on its way.' : <>Nothing there? <button type="button" onClick={async () => { if (await onResend()) setResent(true) }}>Send a new code</button></>}
      </p>
      <button type="button" className={`${styles.text} ${styles.under}`} onClick={onBack}>Use a different email</button>
    </div>
  )
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.500c3.500 0 6.700 1.200 9.200 3.600l6.900-6.900A24 24 0 0 0 2.600 13.200l8 6.200A14.300 14.300 0 0 1 24 9.500z" />
      <path fill="#4285F4" d="M47 24.600c0-1.600-.2-3.100-.4-4.600H24v9h12.900a11 11 0 0 1-4.800 7.200l7.700 6A23.500 23.500 0 0 0 47 24.600z" />
      <path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600z" />
      <path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300a14.300 14.300 0 0 1-13.400-9.900l-8 6.200A24 24 0 0 0 24 48z" />
    </svg>
  )
}

export default function AuthForm({ options }: { options: AuthOptions }) {
  return (
    <Suspense>
      <AuthScreen options={options} />
    </Suspense>
  )
}
