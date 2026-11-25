import { createHmac } from 'node:crypto'
import { cookies, headers } from 'next/headers'
import { NextResponse } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import type { User } from '@supabase/supabase-js'

let adminClient: SupabaseClient | null = null

export function getAdminClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  if (!adminClient) {
    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  }
  return adminClient
}

async function getAuthedUser(): Promise<User | null> {
  const cookieStore = await cookies()
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll() {
          // Read-only in route handlers; session refresh is handled by middleware
        },
      },
    }
  )
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

// In-process backstop used only when the database limiter is unreachable.
// It is per-instance rather than global, so it does not replace the DB limiter —
// it just bounds the blast radius instead of degrading to "no limit at all".
const memoryCounters = new Map<string, { windowStart: number; count: number }>()

function checkMemoryRateLimit(
  userId: string,
  route: string,
  limit: number,
  windowSeconds: number
): boolean {
  const windowMs = windowSeconds * 1000
  const now = Date.now()
  const windowStart = Math.floor(now / windowMs) * windowMs
  const key = `${userId}:${route}`

  const entry = memoryCounters.get(key)
  if (!entry || entry.windowStart !== windowStart) {
    memoryCounters.set(key, { windowStart, count: 1 })
    // Opportunistic cleanup so the map cannot grow without bound
    if (memoryCounters.size > 5000) {
      for (const [k, v] of memoryCounters) {
        if (v.windowStart !== windowStart) memoryCounters.delete(k)
      }
    }
    return true
  }

  entry.count += 1
  return entry.count <= limit
}

async function checkRateLimit(
  userId: string,
  route: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const admin = getAdminClient()

  // If the admin client or RPC is unavailable we still avoid hard-failing the
  // product, but we fall back to the in-process limiter rather than to no limit.
  if (!admin) {
    console.error('[rate-limit] admin client unavailable, using in-process limiter')
    return checkMemoryRateLimit(userId, route, limit, windowSeconds)
  }

  const { data, error } = await admin.rpc('check_rate_limit', {
    p_user_id: userId,
    p_route: route,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })
  if (error) {
    console.error(`[rate-limit] RPC failed for ${route}:`, error.message)
    return checkMemoryRateLimit(userId, route, limit, windowSeconds)
  }
  return data === true
}

const RATE_LIMITED = () =>
  NextResponse.json({ error: 'Rate limit exceeded. Please try again later.' }, { status: 429 })

/**
 * Stable per-IP key in UUID form, so anonymous callers share the api_usage
 * table and check_rate_limit RPC with signed-in users. HMAC'd with a server
 * secret rather than plain-hashed: the IPv4 space is small enough that an
 * unkeyed hash stored in the table could be reversed by brute force.
 */
async function ipRateLimitKey(): Promise<string> {
  const h = await headers()
  // On Vercel the platform sets x-forwarded-for itself (client values are
  // overwritten), so its first entry is the real client IP.
  const ip =
    h.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    h.get('x-real-ip')?.trim() ||
    'unknown'
  const hex = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'liveability-rate-limit')
    .update(`ip:${ip}`)
    .digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

/**
 * Draw from a budget shared by every caller and server instance — for
 * upstream services whose fair-use limit applies to us as a whole (e.g.
 * geodienste.ch: 10 requests/minute per service). Returns false when the
 * budget for the current window is spent.
 */
export async function consumeSharedQuota(
  name: string,
  limit: number,
  windowSeconds: number
): Promise<boolean> {
  const hex = createHmac('sha256', 'liveability-shared-quota').update(name).digest('hex')
  const key = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
  return checkRateLimit(key, `quota:${name}`, limit, windowSeconds)
}

/**
 * Rate-limit guard for public routes that don't require sign-in, keyed on the
 * caller's IP instead of their account. Returns null when allowed, or a 429
 * response the route should return immediately.
 */
export async function guardAnonymousRequest(
  route: string,
  limit: number,
  windowSeconds: number
): Promise<NextResponse | null> {
  const allowed = await checkRateLimit(await ipRateLimitKey(), route, limit, windowSeconds)
  return allowed ? null : RATE_LIMITED()
}

/**
 * Auth + rate-limit guard for API routes.
 * Returns { user } on success, or a NextResponse (401/429) the route should return immediately.
 */
export async function guardRequest(
  route: string,
  limit: number,
  windowSeconds: number
): Promise<{ user: User } | { response: NextResponse }> {
  const user = await getAuthedUser()
  if (!user) {
    return { response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  }

  const allowed = await checkRateLimit(user.id, route, limit, windowSeconds)
  if (!allowed) {
    return { response: RATE_LIMITED() }
  }

  return { user }
}

// ─── guest access ────────────────────────────────────────────────────────────
//
// The search works without an account. Signed-in users keep their per-user
// limit; guests are limited per IP (the HMAC'd key above, never the raw IP),
// at roughly a third of the signed-in limit. A guest 429 carries the
// X-Guest-Limit header and code 'guest_limit', so the app can offer sign-up
// instead of showing an error (components/SignupPrompt.tsx).

export const GUEST_LIMIT_HEADER = 'X-Guest-Limit'

export function guestLimited(route: string): NextResponse {
  return NextResponse.json(
    { error: "You've hit the guest limit. Create a free account to keep searching.", code: 'guest_limit', route },
    { status: 429, headers: { [GUEST_LIMIT_HEADER]: '1' } }
  )
}

/**
 * A daily budget shared by all guests together, for upstreams billed per call
 * (Google Geocoding, Google Solar), so a burst of guest traffic can't run up
 * the bill. Signed-in users never draw from it. False when spent.
 */
export async function guestDailyQuota(route: string, cap: number): Promise<boolean> {
  return consumeSharedQuota(`guest-daily:${route}`, cap, 24 * 60 * 60)
}

/**
 * Like guardRequest, but a signed-out caller is let through as a guest with
 * its own per-IP limit instead of getting a 401. Returns { user } (null for a
 * guest) or the 429 response to return. With guestDailyCap, guests also draw
 * from guestDailyQuota and get the guest 429 once it is spent.
 */
export async function guardRequestOrGuest(
  route: string,
  userLimit: number,
  guestLimit: number,
  windowSeconds: number,
  opts: { guestDailyCap?: number } = {}
): Promise<{ user: User | null } | { response: NextResponse }> {
  const user = await getAuthedUser()
  if (user) {
    const allowed = await checkRateLimit(user.id, route, userLimit, windowSeconds)
    return allowed ? { user } : { response: RATE_LIMITED() }
  }
  if (!(await checkRateLimit(await ipRateLimitKey(), route, guestLimit, windowSeconds))) {
    return { response: guestLimited(route) }
  }
  if (opts.guestDailyCap !== undefined && !(await guestDailyQuota(route, opts.guestDailyCap))) {
    return { response: guestLimited(route) }
  }
  return { user: null }
}
