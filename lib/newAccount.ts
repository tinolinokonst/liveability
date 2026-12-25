import type { User } from '@supabase/supabase-js'
import { capture } from './analytics'

const JUST_NOW_MS = 10 * 60 * 1000

/** Google and email codes sign people in and up the same way: only a brand-new account is a sign-up */
export function captureIfNewAccount(user: User | null | undefined, fromFeature: string | null = null): void {
  if (!user || Date.now() - Date.parse(user.created_at) > JUST_NOW_MS) return
  capture('signup_completed', { from_feature: fromFeature })
}
