"use client"

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useFeatureFlags } from '@/components/FeatureFlags'
import { Expand, ViewSwap } from '@/components/motion'
import { ExampleScene } from '@/components/onboarding/Scene'
import styles from '@/components/onboarding/onboarding.module.css'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase'
import { POOR_TEXT } from '@/lib/colors'

const MIN_PASSWORD_LENGTH = 8

// Landing page for password-recovery links. By the time the user gets here the
// /auth/callback route has already exchanged the recovery code for a session,
// so updateUser() can set the new password directly. Without that session (the
// link expired, was reused, or was opened in a different browser) there is
// nothing to update, so we say so and point back to the request form.
export default function ResetPasswordPage() {
  const router = useRouter()
  const { us } = useFeatureFlags()
  const [status, setStatus] = useState<'checking' | 'ready' | 'no-session' | 'done'>('checking')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data }) => {
      setStatus(data.session ? 'ready' : 'no-session')
    })
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`)
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)
    const supabase = createClient()
    const { error } = await supabase.auth.updateUser({ password })
    setLoading(false)

    if (error) {
      setError(error.message)
      return
    }
    setStatus('done')
  }

  return (
    // The same layout as /auth
    <div className={styles.app}>
      <div className={styles.side}>
        <header className={styles.top}>
          <Link href="/" className={styles.brand}>Liveability</Link>
        </header>
        <div className={styles.stage}>
          <div className={styles.step}>
            <h1>Set a new password</h1>
            {/* Checking → form → done: crossfade, with the card easing to each height */}
            <Expand>
            <ViewSwap viewKey={status} depth={status === 'done' ? 1 : 0}>

            {status === 'checking' && (
              <p className="text-sm mt-4" style={{ color: '#a0a0a0' }}>Checking your reset link...</p>
            )}

            {status === 'no-session' && (
              <div className="flex flex-col gap-4 mt-4">
                <div
                  className="rounded-xl px-4 py-3 text-sm"
                  style={{ backgroundColor: '#ef44441a', color: POOR_TEXT, border: '1px solid #ef444433' }}
                >
                  This reset link has expired, was already used, or was opened in a different
                  browser from the one you requested it in.
                </div>
                <Link
                  href="/auth?mode=forgot"
                  className={`${styles.main} ${styles.wide}`}
                >
                  Request a new link
                </Link>
              </div>
            )}

            {status === 'done' && (
              <div className="flex flex-col gap-4 mt-4">
                <div
                  className="rounded-xl px-4 py-3 text-sm"
                  style={{ backgroundColor: '#22c55e1a', color: '#22c55e', border: '1px solid #22c55e33' }}
                >
                  Your password has been updated.
                </div>
                <button
                  onClick={() => router.replace('/dashboard')}
                  className={`${styles.main} ${styles.wide}`}
                >
                  Continue to dashboard
                </button>
              </div>
            )}

            {status === 'ready' && (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4 mt-4">
                <div>
                  <div className={styles.labelRow}><label htmlFor="reset-new">New password</label></div>
                  <input
                    id="reset-new"
                    type="password"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    className={styles.input}
                  />
                </div>
                <div>
                  <div className={styles.labelRow}><label htmlFor="reset-confirm">Confirm new password</label></div>
                  <input
                    id="reset-confirm"
                    type="password"
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    autoComplete="new-password"
                    className={styles.input}
                  />
                </div>

                {error && (
                  <div
                    className="rounded-xl px-4 py-3 text-sm"
                    style={{ backgroundColor: '#ef44441a', color: POOR_TEXT, border: '1px solid #ef444433' }}
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className={`${styles.main} ${styles.wide}`}
                >
                  {loading ? 'One moment…' : 'Update password'}
                </button>
              </form>
            )}
            </ViewSwap>
            </Expand>
          </div>
        </div>
      </div>
      <div className={styles.sceneSlot}><ExampleScene us={us} /></div>
    </div>
  )
}
