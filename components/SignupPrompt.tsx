"use client"

// One sign-up prompt for every guest moment of intent (save, construction
// watch, AI Match, Saved Addresses, the guest rate limit). Features call
// promptSignup(feature, { next, pending }); the pending action is stored
// before the person leaves for /auth and completed after they sign in
// (lib/guest.ts). Closing keeps them where they were.
//
// For guests it also listens for the guest 429 on any /api/ call, so a limit
// reached by a background card (not just the search box) still ends in the
// friendly prompt rather than a dead "unavailable".

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Bookmark, Columns3, HardHat, Heart, Sparkles, Lock, X } from 'lucide-react'
import Modal from './motion/Modal'
import { capture } from '@/lib/analytics'
import {
  authHref,
  GUEST_LIMIT_MESSAGE,
  isGuestLimitResponse,
  setPendingAction,
  type PendingAction,
  type SignupFeature,
} from '@/lib/guest'
import { ACCENT, MUTED } from '@/lib/colors'

interface PromptCopy { title: string; body: string; icon: typeof Lock }

export const PROMPT_COPY: Record<SignupFeature, PromptCopy> = {
  save: { title: 'Save this address', body: 'Create a free account to save and compare addresses.', icon: Heart },
  watch: { title: 'Get an email when construction starts nearby', body: "Create a free account and we'll email you when a building permit is published within 300 m of this address.", icon: HardHat },
  ai_match: { title: 'AI Match', body: 'AI Match finds neighborhoods from a plain-English description. Free with an account.', icon: Sparkles },
  saved_tab: { title: 'Keep the places you are considering', body: 'Save addresses and areas to come back to them, refresh their data and compare them. Free with an account.', icon: Bookmark },
  rate_limit: { title: 'Guest limit reached', body: GUEST_LIMIT_MESSAGE, icon: Lock },
  compare: { title: 'Compare addresses side by side', body: 'Create a free account to save addresses and compare up to four of them side by side.', icon: Columns3 },
}

interface PromptOptions {
  /** Where to come back to after sign-in; defaults to the current page */
  next?: string
  /** Done for them once they're signed in */
  pending?: PendingAction
  /** Overrides the feature's title, e.g. "Save this area" */
  title?: string
}

interface PromptState extends PromptOptions { feature: SignupFeature }

const SignupPromptContext = createContext<(feature: SignupFeature, opts?: PromptOptions) => void>(() => {})

export const useSignupPrompt = () => useContext(SignupPromptContext)

const currentPath = () => (typeof window === 'undefined' ? '/dashboard' : window.location.pathname + window.location.search)

/** The two buttons, shared by the modal and the in-page panels (AI Match, Saved) */
export function SignupButtons({ feature, next, pending, onNavigate }: { feature: SignupFeature; next?: string; pending?: PendingAction; onNavigate?: () => void }) {
  const target = next ?? currentPath()
  const go = (button: 'signup' | 'login') => {
    if (pending) setPendingAction(pending)
    capture('signup_prompt_clicked', { feature, button })
    onNavigate?.()
  }
  return (
    <div className="flex flex-col sm:flex-row gap-2">
      <Link
        href={authHref('signup', target, feature)}
        onClick={() => go('signup')}
        className="flex-1 flex items-center justify-center text-center whitespace-nowrap px-3 py-2.5 rounded-xl text-sm font-bold text-on-accent"
        style={{ backgroundColor: ACCENT }}
      >
        Create free account
      </Link>
      <Link
        href={authHref('login', target, feature)}
        onClick={() => go('login')}
        className="flex-1 flex items-center justify-center text-center whitespace-nowrap px-3 py-2.5 rounded-xl text-sm font-semibold"
        style={{ backgroundColor: '#2a2a2a', color: '#e0e0e0', border: '1px solid #3a3a3a' }}
      >
        Log in
      </Link>
    </div>
  )
}

export function SignupPromptProvider({ guest, children }: { guest: boolean; children: React.ReactNode }) {
  const [prompt, setPrompt] = useState<PromptState | null>(null)
  const lastLimitPrompt = useRef(0)

  const promptSignup = useCallback((feature: SignupFeature, opts: PromptOptions = {}) => {
    capture('signup_prompt_shown', feature === 'compare' ? { feature, trigger: 'compare' } : { feature })
    setPrompt({ feature, ...opts })
  }, [])

  // Guests only: a guest 429 from any /api/ route opens the limit prompt
  // (at most once every 30 s, however many cards hit it at once)
  useEffect(() => {
    if (!guest || typeof window === 'undefined') return
    const original = window.fetch
    const patched: typeof fetch = async (input, init) => {
      const res = await original(input, init)
      try {
        const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
        if (isGuestLimitResponse(res) && new URL(url, window.location.href).pathname.startsWith('/api/')) {
          const route = new URL(url, window.location.href).pathname.replace(/^\/api\//, '')
          capture('guest_limit_hit', { route })
          if (Date.now() - lastLimitPrompt.current > 30_000) {
            lastLimitPrompt.current = Date.now()
            promptSignup('rate_limit')
          }
        }
      } catch { /* never let the check break a request */ }
      return res
    }
    window.fetch = patched
    return () => { if (window.fetch === patched) window.fetch = original }
  }, [guest, promptSignup])

  const copy = prompt ? PROMPT_COPY[prompt.feature] : null

  return (
    <SignupPromptContext.Provider value={promptSignup}>
      {children}
      {prompt && copy && (
        <Modal
          onClose={() => setPrompt(null)}
          ariaLabel={prompt.title ?? copy.title}
          panelClassName="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-4"
          panelStyle={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
        >
          {close => (
            <>
              <div className="flex items-start justify-between gap-3">
                <span className="w-9 h-9 rounded-full flex items-center justify-center shrink-0" style={{ backgroundColor: '#f973161a', color: ACCENT }}>
                  <copy.icon size={17} />
                </span>
                <button onClick={close} aria-label="Close" className="p-1 rounded-lg transition-colors hover:bg-[#2a2a2a]" style={{ color: '#a0a0a0' }}>
                  <X size={18} />
                </button>
              </div>
              <div>
                <h3 className="text-white font-bold text-lg leading-snug">{prompt.title ?? copy.title}</h3>
                <p className="text-sm mt-1.5 leading-relaxed" style={{ color: '#a0a0a0' }}>{copy.body}</p>
              </div>
              <SignupButtons feature={prompt.feature} next={prompt.next} pending={prompt.pending} />
              {prompt.feature !== 'rate_limit' && (
                <p className="text-xs text-center" style={{ color: MUTED }}>Searching stays free without an account.</p>
              )}
            </>
          )}
        </Modal>
      )}
    </SignupPromptContext.Provider>
  )
}
