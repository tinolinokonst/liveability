// Which ways to sign in /auth offers. Server only.

export interface AuthOptions {
  /** "Continue with Google": on as soon as the provider is enabled in Supabase */
  google: boolean
  /** A 6-digit code by email instead of a password */
  emailCode: boolean
}

/** Supabase's public auth settings, re-read every 5 minutes. Unreachable: no Google button. */
async function googleEnabled(): Promise<boolean> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return false
  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(2000),
    })
    if (!res.ok) return false
    const settings = await res.json() as { external?: { google?: boolean } }
    return settings.external?.google === true
  } catch {
    return false
  }
}

/**
 * EMAIL_CODE_LOGIN=true offers the code. Leave it off until Supabase's
 * "Magic Link" and "Confirm signup" email templates contain {{ .Token }}:
 * the default ones carry only a link, and people would wait for a code that
 * never comes. That can't be detected from here, hence the flag.
 */
export async function authOptions(): Promise<AuthOptions> {
  return { google: await googleEnabled(), emailCode: process.env.EMAIL_CODE_LOGIN === 'true' }
}
