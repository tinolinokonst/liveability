"use client"

import { useState } from 'react'
import { motion } from 'framer-motion'
import {
  Wind,
  Footprints,
  Shield,
  Bot,
  Database,
  Link2,
  RefreshCw,
  Calculator,
  Clock,
  Lock,
  ChevronDown,
  X,
  Check,
} from 'lucide-react'
import SiteHeader from '@/components/SiteHeader'
import { useFeatureFlags } from '@/components/FeatureFlags'
import BackgroundDecor from '@/components/BackgroundDecor'
import Reveal from '@/components/Reveal'

const METHODOLOGY = [
  {
    icon: Wind,
    title: 'Air Quality',
    desc: 'BAFU (Swiss Federal Office for the Environment) annual air pollution modeling — PM2.5, PM10, NO₂, and ozone — sampled at the exact coordinates of the searched address and compared against Swiss limit values.',
  },
  {
    icon: Footprints,
    title: 'Walkability & Amenities',
    desc: 'Grocery stores, parks, schools, libraries, healthcare, dining, banks, places of worship, and parking are all community-mapped on OpenStreetMap and counted within the radius you choose, or a fixed one where the card says so.',
  },
  {
    icon: Shield,
    title: 'Safety',
    desc: 'Canton-level indicator from the Swiss Federal Statistical Office’s Police Crime Statistics (offences per 1,000 residents). Clearly labeled canton-level — Switzerland does not publish address-level crime data.',
  },
]

// United States (shown while US coverage is on). Every US card names its own source.
const METHODOLOGY_US = [
  {
    icon: Wind,
    title: 'Environment',
    desc: 'Current air quality from AirNow and annual averages from the EPA Air Quality System; weather alerts and heat risk from the National Weather Service; modeled transportation noise from the Bureau of Transportation Statistics; sunlight from the National Laboratory of the Rockies (formerly NREL).',
  },
  {
    icon: Footprints,
    title: 'Getting around & daily life',
    desc: 'EPA’s National Walkability Index; transit stops from OpenStreetMap and transit agencies from the Mobility Database; schools from NCES; grocery stores from OpenStreetMap with the USDA Food Access Research Atlas; county broadband availability from the FCC; health estimates from CDC PLACES and the CDC/ATSDR Social Vulnerability Index.',
  },
  {
    icon: Shield,
    title: 'Safety, community & cost',
    desc: 'FBI Crime Data Explorer rates for the city’s police department (or county sheriff) — clearly labeled city/agency level, not address level. Census ACS tract figures, Opportunity Atlas upward mobility, HUD Fair Market Rents, and a monthly budget from 2026 federal and state income tax rules.',
  },
  {
    icon: Database,
    title: 'Risks',
    desc: 'FEMA flood zones and National Risk Index ratings (including wildfire), and EPA-listed Superfund, brownfield and toxic-release sites within a mile.',
  },
]

const FRESHNESS_US = [
  { icon: Wind, title: 'Air & weather (US)', desc: 'AirNow and NWS alerts are near real time; EPA annual air data, crime figures (FBI, latest full year) and Census ACS (5-year, latest release) update yearly.' },
  { icon: Footprints, title: 'Rent & tax (US)', desc: 'HUD Fair Market Rents, the latest year in HUD’s open data (named on each card); federal and state income tax rules for 2026.' },
]

const FRESHNESS = [
  { icon: Wind, title: 'Air quality', swiss: true, desc: 'BAFU annual pollution modeling, updated yearly; Open-Meteo’s modeled current air quality as fallback.' },
  { icon: Shield, title: 'Crime data', swiss: true, desc: 'FSO Police Crime Statistics, published annually (currently 2024 data).' },
  { icon: Footprints, title: 'OpenStreetMap amenities', desc: 'Community-maintained, generally accurate but can lag for very recent openings or closures.' },
]

const FAQ_US = [
  {
    q: 'Which countries are covered?',
    a: 'Switzerland and the United States. Swiss addresses use federal and cantonal open data; US addresses use federal sources such as the Census Bureau, EPA, FEMA, NWS, HUD, the FBI and the CDC, plus OpenStreetMap.',
  },
  {
    q: 'Is Liveability free?',
    a: 'Yes. Searching addresses, comparing them, exploring areas, and saving addresses to your account are all free.',
  },
  {
    q: 'How accurate is the data?',
    a: 'Every number comes from its named source at the time of your search, and each card says whether it describes the address, the neighbourhood (census tract) or a whole city or county. US crime figures, for example, are city/agency level, not address level.',
  },
  {
    q: 'Is the US Monthly Budget tax advice?',
    a: 'No. It is an estimate from 2026 federal and state income tax rules, FICA and HUD Fair Market Rents, assuming wages only and the standard deduction. Local income taxes and pre-tax savings are not included. It is not tax or financial advice.',
  },
  {
    q: 'What if a data point seems wrong?',
    a: 'Click any metric to see its source and a link to the underlying data. If something looks off, it likely reflects the source data itself — OpenStreetMap in particular can be edited by anyone, so feel free to correct it there.',
  },
]

const FAQ = [
  {
    q: 'Why Switzerland?',
    a: 'Switzerland has dense, high-quality OpenStreetMap coverage, excellent public transit worth measuring, and huge variation in rent and quality of life between cities — exactly the trade-offs Liveability is built to surface.',
  },
  {
    q: 'Is Liveability free?',
    a: 'Yes. Searching addresses, comparing them, exploring areas, and saving addresses to your account are all free.',
  },
  {
    q: 'How accurate is the data?',
    a: 'Every number comes directly from its source — BAFU, swisstopo, the FSO, OpenStreetMap, or Google — at the time of your search. Accuracy depends on how current and complete those sources are; see the Data Freshness section above for details.',
  },
  {
    q: 'Can I request other countries?',
    a: 'Not yet, but expanding beyond Switzerland is on the roadmap. The same data sources (Open-Meteo, OpenStreetMap, and open-data portals) exist for most of Europe.',
  },
  {
    q: 'What if a data point seems wrong?',
    a: 'Click any metric to see its source and a link to the underlying data. If something looks off, it likely reflects the source data itself — OpenStreetMap in particular can be edited by anyone, so feel free to correct it there.',
  },
]

function FaqItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="rounded-xl" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-3 text-left p-4"
      >
        <span className="text-white font-semibold text-sm">{q}</span>
        <ChevronDown
          size={18}
          style={{ color: '#a0a0a0', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 250ms ease' }}
        />
      </button>
      <div
        className="grid overflow-hidden"
        style={{
          gridTemplateRows: open ? '1fr' : '0fr',
          opacity: open ? 1 : 0,
          transition: 'grid-template-rows 250ms ease, opacity 250ms ease',
        }}
      >
        <div className="overflow-hidden">
          <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed px-4 pb-4">
            {a}
          </p>
        </div>
      </div>
    </div>
  )
}

const cardHover = {
  whileHover: { y: -4, boxShadow: '0 12px 24px -8px rgba(249, 115, 22, 0.25)', borderColor: '#f9731666' },
  transition: { duration: 0.25, ease: 'easeOut' },
} as const

export default function HowItWorks() {
  const { us } = useFeatureFlags()
  // With both countries shown, the Swiss-only rows say so like the US ones do
  const freshness = us ? [...FRESHNESS.map(f => (f.swiss ? { ...f, title: `${f.title} (CH)` } : f)), ...FRESHNESS_US] : FRESHNESS
  const faq = us ? FAQ_US : FAQ
  return (
    <div className="min-h-screen relative" style={{ backgroundColor: '#0f0f0f' }}>
      <BackgroundDecor />
      <SiteHeader />

      <div className="max-w-5xl mx-auto px-6 py-16 flex flex-col gap-32">
        {/* Hero */}
        <section className="max-w-3xl pt-8">
          <motion.h1
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut' }}
            className="text-6xl sm:text-7xl lg:text-8xl font-black text-white leading-[0.95] mb-8 tracking-tight"
          >
            Real data,<br />
            not <span style={{ color: '#f97316' }}>guesswork</span>.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: 'easeOut', delay: 0.1 }}
            className="text-lg sm:text-xl leading-relaxed max-w-xl"
            style={{ color: '#a0a0a0' }}
          >
            Liveability shows sourced data on air quality, safety, walkability and nearby amenities
            for addresses in {us ? 'Switzerland and the United States' : 'Switzerland'}. Each card names its
            source and says whether its figure describes the address, the neighborhood, the city or the canton.
          </motion.p>
        </section>

        {/* Why not just ask AI */}
        <section>
          <Reveal>
            <p style={{ color: '#a0a0a0' }} className="text-xs font-semibold uppercase tracking-widest mb-3">
              The difference
            </p>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-4 tracking-tight">Why not just ask AI?</h2>
            <p style={{ color: '#a0a0a0' }} className="text-base sm:text-lg mb-10 max-w-2xl leading-relaxed">
              General-purpose chatbots are great for a lot of things, but they&apos;re not built to give
              you live, verifiable, address-level data.
            </p>
          </Reveal>
          <div className="grid sm:grid-cols-2 gap-6">
            <Reveal delay={0.05}>
              <motion.div
                className="rounded-2xl p-8 h-full"
                style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
                {...cardHover}
              >
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#2a2a2a' }}>
                    <Bot size={22} style={{ color: '#a0a0a0' }} />
                  </div>
                  <h3 className="text-white font-bold text-lg">AI chatbots</h3>
                </div>
                <ul className="flex flex-col gap-4 text-sm" style={{ color: '#a0a0a0' }}>
                  <li className="flex items-start gap-3">
                    <X size={18} className="shrink-0 mt-0.5" style={{ color: '#ef4444' }} />
                    General knowledge, not tied to a specific address
                  </li>
                  <li className="flex items-start gap-3">
                    <X size={18} className="shrink-0 mt-0.5" style={{ color: '#ef4444' }} />
                    Training data can be outdated
                  </li>
                  <li className="flex items-start gap-3">
                    <X size={18} className="shrink-0 mt-0.5" style={{ color: '#ef4444' }} />
                    No source citations for specific numbers
                  </li>
                  <li className="flex items-start gap-3">
                    <X size={18} className="shrink-0 mt-0.5" style={{ color: '#ef4444' }} />
                    Can&apos;t be independently verified
                  </li>
                </ul>
              </motion.div>
            </Reveal>
            <Reveal delay={0.15}>
              <motion.div
                className="rounded-2xl p-8 h-full relative overflow-hidden"
                style={{ backgroundColor: '#1a1a1a', border: '1px solid #f97316' }}
                {...cardHover}
              >
                <div
                  className="pointer-events-none absolute -top-16 -right-16 w-56 h-56 rounded-full"
                  style={{ background: 'radial-gradient(circle, #f9731633 0%, transparent 70%)' }}
                />
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-11 h-11 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#f973161a' }}>
                    <Database size={22} style={{ color: '#f97316' }} />
                  </div>
                  <h3 className="text-white font-bold text-lg">Liveability</h3>
                </div>
                <ul className="flex flex-col gap-4 text-sm" style={{ color: '#a0a0a0' }}>
                  <li className="flex items-start gap-3">
                    <Check size={18} className="shrink-0 mt-0.5" style={{ color: '#22c55e' }} />
                    Live data for the exact coordinates of your address
                  </li>
                  <li className="flex items-start gap-3">
                    <Check size={18} className="shrink-0 mt-0.5" style={{ color: '#22c55e' }} />
                    {us
                      ? 'Pulled from official sources in each country — Swiss federal offices (BAFU, swisstopo, FSO) and US agencies (EPA, Census Bureau, FEMA, FBI, HUD) — plus OpenStreetMap and Google'
                      : 'Pulled from Swiss federal sources (BAFU, swisstopo, FSO), OpenStreetMap, and Google'}
                  </li>
                  <li className="flex items-start gap-3">
                    <Check size={18} className="shrink-0 mt-0.5" style={{ color: '#22c55e' }} />
                    Every number links back to its source
                  </li>
                  <li className="flex items-start gap-3">
                    <Check size={18} className="shrink-0 mt-0.5" style={{ color: '#22c55e' }} />
                    Updated on each source&apos;s own schedule: some near real time, many once a year (see Data freshness below)
                  </li>
                </ul>
              </motion.div>
            </Reveal>
          </div>
        </section>

        {/* Methodology */}
        <section>
          <Reveal>
            <p style={{ color: '#a0a0a0' }} className="text-xs font-semibold uppercase tracking-widest mb-3">
              Methodology
            </p>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-4 tracking-tight">How the data works</h2>
            <p style={{ color: '#a0a0a0' }} className="text-base sm:text-lg mb-12 max-w-2xl leading-relaxed">
              Each metric comes from a specific, named source.
            </p>
          </Reveal>
          {us && (
            <Reveal>
              <h3 className="text-2xl font-black text-white tracking-tight mb-6">In Switzerland</h3>
            </Reveal>
          )}
          <div className="relative">
            <div
              className="hidden sm:block absolute left-[27px] top-12 bottom-12 w-px"
              style={{ backgroundColor: '#2a2a2a' }}
            />
            <div className="flex flex-col gap-6">
              {METHODOLOGY.map((m, i) => (
                <Reveal key={m.title} delay={i * 0.08}>
                  <motion.div
                    className="rounded-2xl p-6 flex gap-5 items-start relative"
                    style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
                    {...cardHover}
                  >
                    <div
                      className="shrink-0 w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-black relative z-10"
                      style={{ backgroundColor: '#f973161a', color: '#f97316', border: '1px solid #f9731633' }}
                    >
                      {i + 1}
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1.5">
                        <m.icon size={18} style={{ color: '#f97316' }} />
                        <h3 className="text-white font-bold text-base">{m.title}</h3>
                      </div>
                      <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed">{m.desc}</p>
                    </div>
                  </motion.div>
                </Reveal>
              ))}
            </div>
          </div>
          {us && (
            <div className="mt-12 flex flex-col gap-6">
              <Reveal>
                <h3 className="text-2xl font-black text-white tracking-tight">In the United States</h3>
                <p style={{ color: '#a0a0a0' }} className="text-sm mt-2 max-w-2xl leading-relaxed">
                  US addresses use federal open data. Each card names its source and says whether it describes the
                  address, the census tract, or a whole city or county.
                </p>
              </Reveal>
              {METHODOLOGY_US.map((m, i) => (
                <Reveal key={m.title} delay={i * 0.08}>
                  <motion.div className="rounded-2xl p-6 flex gap-4 items-start" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }} {...cardHover}>
                    <m.icon size={18} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                    <div className="flex-1">
                      <h3 className="text-white font-bold text-base mb-1.5">{m.title}</h3>
                      <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed">{m.desc}</p>
                    </div>
                  </motion.div>
                </Reveal>
              ))}
            </div>
          )}
        </section>

        {/* Scores */}
        <section>
          <Reveal>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-10 tracking-tight">How scores are calculated</h2>
          </Reveal>
          <Reveal>
            <div className="rounded-2xl p-6 sm:p-8 flex flex-col gap-6" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}>
              {us && (
                <h3 className="text-white font-bold text-base">Swiss addresses</h3>
              )}
              <div className="flex items-start gap-4">
                <Calculator size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                  <span className="text-white font-semibold">Amenity scores</span> (grocery, transit, parks,
                  schools, healthcare, dining, libraries, banks, worship, parking) are based on how many
                  of each are found within the radius you select, or the fixed one the card names. Transit is
                  scored on the distance to the nearest station and its weekday departures between 08:00 and
                  09:00 instead, and only falls back to counting stops when that source is unavailable.
                </p>
              </div>
              <div className="flex items-start gap-4">
                <Calculator size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                  <span className="text-white font-semibold">Air quality</span> compares modeled pollutant
                  concentrations (PM2.5, PM10, NO₂, ozone) against Swiss legal limit values — an index of 50
                  means pollution at the limit — and translates that into a score and category.
                </p>
              </div>
              <div className="flex items-start gap-4">
                <Calculator size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                  <span className="text-white font-semibold">Safety score</span> is inverse to the canton&apos;s
                  offence rate per 1,000 residents in the FSO Police Crime Statistics — fewer offences means a
                  higher score. It describes the whole canton, not the street.
                </p>
              </div>
              <div className="flex items-start gap-4">
                <Calculator size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                  <span className="text-white font-semibold">Liveability Score</span> is a weighted average of
                  eleven metrics: air quality, walkability, grocery, transit, green space, schools, healthcare,
                  dining, safety, sunlight and quiet, re-weighted over whichever have data. If less than half
                  of that weight could be measured, there is no score. A natural hazard zone (−3 low, −8 medium, −15 high) or a contaminated site at or near the address lowers it.
                </p>
              </div>
              {us && (
                <>
                  <h3 className="text-white font-bold text-base pt-2">US addresses</h3>
                  <div className="flex items-start gap-4">
                    <Calculator size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                    <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                      <span className="text-white font-semibold">Liveability Score</span> uses the same method and
                      the Swiss weights for the eight metrics both countries share: air quality (EPA AQI),
                      walkability (EPA National Walkability Index), grocery stores, transit, schools, safety (FBI
                      rates for the city, not the street), sunlight and quiet, re-weighted over whichever have data.
                      Green space, healthcare and dining aren&apos;t measured for US addresses yet. A FEMA high-risk
                      flood zone (−8, or −15 on the coast) or a Superfund site within a quarter mile (−4) lowers the
                      score.
                    </p>
                  </div>
                </>
              )}
              <div className="flex items-start gap-4">
                <Link2 size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                  Scores are a quick summary, but the underlying raw numbers — counts, distances,
                  AQI readings, incident totals — are always visible and clickable for full detail.
                </p>
              </div>
            </div>
          </Reveal>
        </section>

        {/* Data freshness */}
        <section>
          <Reveal>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-10 tracking-tight">Data freshness</h2>
          </Reveal>
          <div className="grid sm:grid-cols-2 gap-6">
            {freshness.map((f, i) => (
              <Reveal key={f.title} delay={i * 0.05}>
                <motion.div
                  className="rounded-2xl p-6 flex gap-4 h-full"
                  style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }}
                  {...cardHover}
                >
                  <RefreshCw size={20} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
                  <div>
                    <h3 className="text-white font-bold text-sm mb-1.5">{f.title}</h3>
                    <p style={{ color: '#a0a0a0' }} className="text-sm leading-relaxed">{f.desc}</p>
                  </div>
                </motion.div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* Privacy */}
        <section>
          <Reveal>
            <h2 className="text-4xl sm:text-5xl font-black text-white mb-10 tracking-tight">Privacy</h2>
            <motion.div className="rounded-2xl p-6 sm:p-8 flex gap-4" style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a' }} {...cardHover}>
              <Lock size={22} className="shrink-0 mt-0.5" style={{ color: '#f97316' }} />
              <p style={{ color: '#a0a0a0' }} className="text-sm sm:text-base leading-relaxed">
                Addresses you save are tied to your account only — they&apos;re never shared or sold.
                You can delete any saved address at any time.
              </p>
            </motion.div>
          </Reveal>
        </section>

        {/* FAQ */}
        <section className="pb-16">
          <Reveal>
            <div className="flex items-center gap-3 mb-10">
              <Clock size={28} style={{ color: '#f97316' }} />
              <h2 className="text-4xl sm:text-5xl font-black text-white tracking-tight">FAQ</h2>
            </div>
          </Reveal>
          <div className="flex flex-col gap-3">
            {faq.map((item, i) => (
              <Reveal key={item.q} delay={i * 0.04}>
                <FaqItem q={item.q} a={item.a} />
              </Reveal>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
