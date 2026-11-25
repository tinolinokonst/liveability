"use client"

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { authCallbackUrl, safeNextPath } from '@/lib/site'
import { withParam } from '@/lib/guest'
import { capture } from '@/lib/analytics'
import Link from 'next/link'
import CoverageNote from '@/components/CoverageNote'
import { Expand, ViewSwap } from '@/components/motion'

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
/** The confirmation cards shown after a reset link or a sign-up email is sent */
type Sent = 'reset-sent' | 'check-email'
type View = Mode | Sent

// Slide direction between views: deeper slides in from the right, back from the left
const VIEW_DEPTH: Record<View, number> = { login: 0, signup: 1, forgot: 1, 'reset-sent': 2, 'check-email': 2 }

function initialMode(param: string | null): Mode {
  return param === 'signup' || param === 'forgot' ? param : 'login'
}

function AuthForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [mode, setMode] = useState<Mode>(() => initialMode(searchParams.get('mode')))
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
  // sign-up prompt sent them here, for analytics
  const next = safeNextPath(searchParams.get('next')) ?? '/dashboard'
  const fromFeature = searchParams.get('from')

  useEffect(() => {
    capture('auth_page_viewed', { mode: initialMode(searchParams.get('mode')), from_feature: fromFeature })
    // Once per visit to the page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function goTo(m: Mode) {
    setMode(m)
    setSent(null)
    setError(null)
  }

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) router.replace(next)
    })
  }, [router, next])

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
      if (error) {
        setError(error.message)
      } else {
        // Same confirmation whether or not the address has an account, so this
        // form can't be used to discover which emails are registered.
        setSent('reset-sent')
      }
    } else if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) {
        setError(error.message)
      } else {
        router.push(next)
      }
    } else {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.')
        setLoading(false)
        return
      }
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
        setError(error.message)
      } else {
        capture('signup_completed', { from_feature: fromFeature })
        // Projects without email confirmation sign the user in straight away
        if (data.session) router.push(next)
        else setSent('check-email')
      }
    }

    setLoading(false)
  }

  return (
    <>
      <header className="px-6 py-4" style={{ borderBottom: '1px solid #2a2a2a' }}>
        <Link href="/" className="font-black text-white text-lg tracking-tight">
          Liveability
        </Link>
      </header>
      <div className="flex items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <p style={{ color: '#a0a0a0' }} className="text-sm">
            Location intelligence beyond the listing
          </p>
          <p className="text-xs font-semibold mt-1" style={{ color: '#f97316' }}>
            <CoverageNote />
          </p>
        </div>

        {/* Card: its height eases between views (Expand) while the views
            crossfade (ViewSwap). Log in and Sign up share the tab bar, so only
            the form below it swaps between those two. */}
        <div
          className="rounded-2xl p-8"
          style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
        >
          <Expand>
            <ViewSwap viewKey={mode === 'forgot' || sent ? view : 'account'} depth={VIEW_DEPTH[view]}>
              {sent ? (
                <SentCard
                  title={sent === 'reset-sent' ? 'Check your inbox' : 'Confirm your email'}
                  text={sent === 'reset-sent'
                    ? 'If an account exists for that email, a password reset link is on its way. Open it in this browser.'
                    : 'Check your email to confirm your account — the link will sign you in.'}
                  email={email}
                  onBack={() => goTo('login')}
                />
              ) : (
                <>
                  {mode === 'forgot' ? (
                    <div className="mb-6">
                      <h1 className="text-white font-bold">Reset your password</h1>
                      <p className="text-xs mt-1" style={{ color: '#a0a0a0' }}>
                        Enter your account email and we&apos;ll send you a link to set a new password.
                      </p>
                    </div>
                  ) : (
                    <div
                      className="flex p-1 rounded-xl mb-6"
                      style={{ backgroundColor: '#0f0f0f' }}
                    >
                      {(['login', 'signup'] as const).map(m => (
                        <button
                          key={m}
                          onClick={() => goTo(m)}
                          className="flex-1 py-2 rounded-lg text-sm font-semibold transition-all"
                          style={{
                            backgroundColor: mode === m ? '#f97316' : 'transparent',
                            color: mode === m ? 'white' : '#a0a0a0',
                          }}
                        >
                          {m === 'login' ? 'Log in' : 'Sign up'}
                        </button>
                      ))}
                    </div>
                  )}

                  <ViewSwap viewKey={mode} depth={VIEW_DEPTH[mode]}>
                    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1.5 block" style={{ color: '#a0a0a0' }}>
                          Email
                        </label>
                        <input
                          type="email"
                          value={email}
                          onChange={e => setEmail(e.target.value)}
                          required
                          placeholder="you@example.com"
                          className="w-full px-4 py-3 rounded-xl text-sm text-white placeholder-[#a0a0a0] outline-none focus:ring-2 focus:ring-[#f97316] transition-all"
                          style={{ backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }}
                        />
                      </div>

                      {mode !== 'forgot' && (
                        <div>
                          <div className="flex items-baseline justify-between mb-1.5">
                            <label className="text-xs font-medium" style={{ color: '#a0a0a0' }}>
                              Password
                            </label>
                            {mode === 'login' && (
                              <button
                                type="button"
                                onClick={() => goTo('forgot')}
                                className="text-xs hover:underline"
                                style={{ color: '#f97316' }}
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <input
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            required
                            placeholder="••••••••"
                            minLength={8}
                            className="w-full px-4 py-3 rounded-xl text-sm text-white placeholder-[#a0a0a0] outline-none focus:ring-2 focus:ring-[#f97316] transition-all"
                            style={{ backgroundColor: '#0f0f0f', border: '1px solid #2a2a2a' }}
                          />
                        </div>
                      )}

                      {error && (
                        <div
                          className="rounded-xl px-4 py-3 text-sm"
                          style={{ backgroundColor: '#ef44441a', color: '#ef4444', border: '1px solid #ef444433' }}
                        >
                          {error}
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full py-3 rounded-xl font-bold text-white text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed mt-1"
                        style={{ backgroundColor: '#f97316' }}
                      >
                        {loading
                          ? '...'
                          : mode === 'login' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
                      </button>

                      {mode === 'forgot' && (
                        <button
                          type="button"
                          onClick={() => goTo('login')}
                          className="text-xs self-center hover:underline"
                          style={{ color: '#a0a0a0' }}
                        >
                          Back to log in
                        </button>
                      )}
                    </form>
                  </ViewSwap>
                </>
              )}
            </ViewSwap>
          </Expand>
        </div>

      </div>
      </div>
    </>
  )
}

/** Shown once a reset link or a confirmation email has been sent */
function SentCard({ title, text, email, onBack }: { title: string; text: string; email: string; onBack: () => void }) {
  return (
    <div className="flex flex-col gap-4" role="status">
      <div>
        <h1 className="text-white font-bold">{title}</h1>
        {email && <p className="text-xs mt-1 break-all" style={{ color: '#a0a0a0' }}>{email}</p>}
      </div>
      <div
        className="rounded-xl px-4 py-3 text-sm"
        style={{ backgroundColor: '#22c55e1a', color: '#22c55e', border: '1px solid #22c55e33' }}
      >
        {text}
      </div>
      <button
        type="button"
        onClick={onBack}
        className="text-xs self-center hover:underline"
        style={{ color: '#a0a0a0' }}
      >
        Back to log in
      </button>
    </div>
  )
}

export default function AuthPage() {
  return (
    <Suspense>
      <AuthForm />
    </Suspense>
  )
}
