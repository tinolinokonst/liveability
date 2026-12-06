// The third-party services that run in, or are contacted by, a visitor's
// browser. Defined once and rendered by both app/privacy and
// app/cookie-policy, so the two pages can't drift apart (they previously
// said "three" and "four", and named different services).
//
// Keep this in step with the CSP (lib/csp.ts): every non-'self' origin in
// script-src, img-src and connect-src belongs to one of these entries. Data
// APIs called from our own /api/* routes are NOT listed here: the browser
// never contacts them (they're in the Privacy Policy's data sources instead).
// Vercel Web Analytics is first-party (served from our own domain), so it
// isn't here either; both pages describe it separately.

export interface ThirdPartyService {
  id: string
  name: string
  /** Short form, for the Privacy Policy summary */
  summary: string
  /** Full description, for the Cookie Policy */
  purpose: string
  /** What the browser actually requests */
  hosts: string[]
  link?: { label: string; href: string }
  /** True only if the service sets a cookie (even a first-party one) */
  setsCookies: boolean
  /** Shown when setsCookies is true */
  cookieNote?: string
}

export const THIRD_PARTY_SERVICES: ThirdPartyService[] = [
  {
    id: 'google-maps',
    name: 'Google Maps JavaScript API',
    summary: 'address and place suggestions in the dashboard search boxes',
    purpose:
      'Loaded only on the dashboard, to suggest addresses as you type in the search box and places in the US area finder. It is served from Google’s cookieless API domains and draws no Google map.',
    hosts: ['maps.googleapis.com', 'places.googleapis.com', 'maps.gstatic.com'],
    link: { label: 'Google’s cookie policy', href: 'https://policies.google.com/technologies/cookies' },
    setsCookies: false,
  },
  {
    id: 'swisstopo-tiles',
    name: 'swisstopo map tiles',
    summary: 'the maps on Swiss result pages',
    purpose:
      'The map images on Swiss result pages, from the Federal Office of Topography’s public map service.',
    hosts: ['wmts.geo.admin.ch'],
    link: { label: 'geo.admin.ch terms of use', href: 'https://www.geo.admin.ch/en/general-terms-of-use-fsdi' },
    setsCookies: false,
  },
  {
    id: 'geo-admin-hazards',
    name: 'Federal hazard maps (geo.admin.ch)',
    summary: 'the official maps shown in the Surface Runoff, Hail, Earthquake and Windstorm cards',
    purpose:
      'When you open the Surface Runoff, Hail, Earthquake or Windstorm card, the official federal map (FOEN overland flow, MeteoSwiss hail hazard, FOEN seismic zones or FOEN windstorm hazard) is drawn over the map, as images from the Swiss federal geoportal.',
    hosts: ['wms.geo.admin.ch'],
    link: { label: 'geo.admin.ch terms of use', href: 'https://www.geo.admin.ch/en/general-terms-of-use-fsdi' },
    setsCookies: false,
  },
  {
    id: 'geodienste-hazards',
    name: 'Cantonal hazard maps (geodienste.ch)',
    summary: 'the cantonal hazard map in the Natural Hazards card',
    purpose:
      'When you open the Natural Hazards card, the canton’s official hazard map is drawn over the map, as images from the cantons’ shared geodata platform.',
    hosts: ['geodienste.ch'],
    setsCookies: false,
  },
  {
    id: 'usgs-tiles',
    name: 'USGS map tiles',
    summary: 'the maps of US addresses',
    purpose: 'The map images for US addresses, from the US Geological Survey’s public National Map service.',
    hosts: ['basemap.nationalmap.gov'],
    setsCookies: false,
  },
  {
    id: 'supabase',
    name: 'Supabase',
    summary: 'sign-in and your saved places, once you log in',
    purpose:
      'Our authentication and database provider. Your browser contacts it only when you sign up, log in, or use your account (saved places, construction watch, feedback); a guest’s browser never does.',
    hosts: ['<project>.supabase.co'],
    link: { label: 'Supabase privacy policy', href: 'https://supabase.com/privacy' },
    setsCookies: true,
    cookieNote: 'Its sign-in library sets our one cookie, on our own domain, described above. Supabase’s own domain sets none.',
  },
  {
    id: 'posthog',
    name: 'PostHog (EU cloud)',
    summary: 'product analytics and session replays, through our own domain',
    purpose:
      'Product analytics and session replays, used to improve the product. It runs in cookieless mode: its identifiers live only in the page’s memory and are gone when you reload or close the tab. Its data goes through our own domain to PostHog’s EU cloud, so your browser never contacts a PostHog server directly. If your browser sends Do Not Track or Global Privacy Control, PostHog records nothing.',
    hosts: ['liveability.live/ingest'],
    link: { label: 'PostHog privacy policy', href: 'https://posthog.com/privacy' },
    setsCookies: false,
  },
]

const NUMBER_WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']

/** "Seven", for "Seven third-party services…" */
export function thirdPartyCountWord(): string {
  return NUMBER_WORDS[THIRD_PARTY_SERVICES.length] ?? String(THIRD_PARTY_SERVICES.length)
}

export const COOKIELESS_SERVICES = THIRD_PARTY_SERVICES.filter(s => !s.setsCookies)
export const COOKIE_SETTING_SERVICES = THIRD_PARTY_SERVICES.filter(s => s.setsCookies)
