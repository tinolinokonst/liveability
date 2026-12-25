"use client"

// The illustration beside /start and /auth: a house that fills in from an
// outline as the visitor answers. Drawing only: it knows nothing about the
// address and shows no data.

import { useEffect, useRef, useState } from 'react'
import { SENSITIVE_BLOCK } from '@/lib/analytics'
import type { Priority } from '@/lib/priorities'
import styles from './scene.module.css'

export interface ScenePeople { adults: number; children: number }

export interface SceneState {
  /** An address or area is chosen: the outline becomes a house */
  built?: boolean
  priorities?: readonly Priority[]
  people?: ScenePeople | null
  saved?: boolean
  /** The tag in the corner */
  label?: string
}

const cx = (...names: (string | false | undefined | null)[]) => names.map(n => n && styles[n]).filter(Boolean).join(' ')

const WINDOWS = [[289, 468], [457, 468], [266, 578], [480, 578]] as const
const HAIR = ['#262626', '#7c2d12', '#57534e', '#262626']
const SHIRT = ['#2563eb', '#f97316', '#22c55e', '#eab308']

/** Head and shoulders, standing on (x, y) */
export function Person({ x, y, scale, hair, shirt }: { x: number; y: number; scale: number; hair: string; shirt: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-22 0c0-20 10-26 22-26s22 6 22 26z" fill={shirt} />
      <circle cy="-37" r="13" fill="#e8b48c" />
      <path d="M-14-38c-2-18 30-20 28 0-6-8-20-10-28 0z" fill={hair} />
    </g>
  )
}

function HouseWindow({ x, y, i, person }: { x: number; y: number; i: number; person: 'adult' | 'child' | null }) {
  // Whoever was here last stays drawn while they fade out
  const [shown, setShown] = useState(person)
  if (person && person !== shown) setShown(person)
  return (
    <g className={cx('b', 'w')} style={{ '--i': i + 1 } as React.CSSProperties}>
      <path d={`M${x - 26} ${y}h22v66h-22zM${x + 58} ${y}h22v66h-22z`} fill="#c2410c" />
      <path d={`M${x - 3} ${y - 3}h60v72h-60z`} fill="#262626" />
      <path className={cx('glass')} d={`M${x + 2} ${y + 2}h50v62h-50z`} />
      <g className={cx('o', 'up', person && 'on')} style={{ transitionDelay: person ? `${i * 0.12}s` : '0s' }}>
        {shown && <Person x={x + 27} y={y + 64} scale={shown === 'child' ? 0.72 : 0.95} hair={HAIR[i]} shirt={SHIRT[i]} />}
      </g>
      <path d={`M${x + 27} ${y}v66M${x} ${y + 26}h54`} stroke="#262626" strokeWidth="3" />
    </g>
  )
}

/** Adults upstairs, children downstairs, as many as there are windows for */
function atWindows(p: ScenePeople | null | undefined): ('adult' | 'child' | null)[] {
  if (!p) return [null, null, null, null]
  return [p.adults > 1 ? 'adult' : null, p.adults > 0 ? 'adult' : null, p.children > 0 ? 'child' : null, p.children > 1 ? 'child' : null]
}

// Phones get a wide strip: show the whole scene in it rather than cropping to the roof
const STRIP = '(max-width: 820px), (max-aspect-ratio: 1/1)'

export default function Scene({ built, priorities = [], people: household, saved, label }: SceneState) {
  const has = (p: Priority) => priorities.includes(p)
  const people = atWindows(household)
  const lit = !!household
  const svg = useRef<SVGSVGElement>(null)

  useEffect(() => {
    const mq = window.matchMedia(STRIP)
    const fit = () => {
      svg.current?.setAttribute('viewBox', mq.matches ? '0 150 800 715' : '0 0 800 900')
      svg.current?.setAttribute('preserveAspectRatio', mq.matches ? 'xMidYMid meet' : 'xMidYMid slice')
    }
    fit()
    mq.addEventListener('change', fit)
    return () => mq.removeEventListener('change', fit)
  }, [])

  return (
    // Left out of session replays: the windows show the household, and the tag the address
    <div className={`${styles.scene} ${SENSITIVE_BLOCK}`} aria-hidden="true">
      <svg ref={svg} viewBox="0 0 800 900" preserveAspectRatio="xMidYMid slice">
      <defs>
      <linearGradient id="lv-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#17100e"/><stop offset=".38" stopColor="#4a1d10"/><stop offset=".62" stopColor="#b5430f"/><stop offset=".78" stopColor="#fba55c"/></linearGradient>
      <radialGradient id="lv-lamp"><stop offset="0" stopColor="#ffe3b3" stopOpacity=".85"/><stop offset="1" stopColor="#ffe3b3" stopOpacity="0"/></radialGradient>
      </defs>
      <rect x="-800" y="-600" width="2400" height="1320" fill="url(#lv-sky)"/>
      <g className={cx('o', 'sun', has('sun') && 'on')}><circle cx="655" cy="215" r="92" fill="#ffd9a0" opacity=".22"/><circle cx="655" cy="215" r="60" fill="#ffd9a0"/></g>
      <g className={cx('o', 'up', has('hazards') && 'on')}><path d="M-60 710 120 372l74 118 58-74 210 294z" fill="#572313"/><path d="M340 710 560 420l66 96 74-126 220 320z" fill="#48190e"/><path d="M120 372l-37 70 31-14 22 22 20-20zM700 390l-35 60 30-10 20 22 25-26z" fill="#ffe9d1"/><path d="M40 600c60-30 120 16 190-10M20 640c80-30 150 16 240-8M600 590c50-26 100 14 170-8M590 636c70-28 130 14 220-8" stroke="#f0a36b" strokeWidth="3" fill="none" opacity=".6"/></g>
      <g className={cx('o', 'pop', 'wind', has('air') && 'on')} fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round"><path d="M50 150c90-44 150 40 250 0s130-60 170-20-20 70-44 40"/><path d="M20 215c100-36 170 34 280 0s170-26 210-6"/><path d="M90 280c60-20 110 20 170 0" /></g>
      <rect x="-800" y="700" width="2400" height="900" fill="#1d1310"/>
      <g className={cx('o', 'up', has('school') && 'on')}><path d="M592 700V566h150v134z" fill="#e7d9c8"/><path d="M584 568 667 512l83 56z" fill="#c2410c"/><path d="M655 520v-46h24v46z" fill="#e7d9c8"/><path d="M650 476l17-20 17 20z" fill="#c2410c"/><path d="M667 456v-34h30v16h-30" fill="#f97316" stroke="#fff" strokeWidth="3"/><circle cx="667" cy="545" r="12" fill="#fff" stroke="#262626" strokeWidth="3"/><path d="M667 538v7h6" stroke="#262626" strokeWidth="3" fill="none"/><path d="M608 588h26v32h-26zM700 588h26v32h-26zM608 640h26v32h-26zM700 640h26v32h-26z" fill="#ffd9a0"/><path d="M652 640h30v60h-30z" fill="#262626"/></g>
      <g className={cx('o', 'up', has('grocery') && 'on')}><path d="M24 700V588h176v112z" fill="#efe6da"/><path d="M42 640h92v60H42z" fill="#ffd9a0"/><path d="M150 636h34v64h-34z" fill="#262626"/><path d="M14 588h196v14a16 16 0 0 1-32 0 16 16 0 0 1-33 0 16 16 0 0 1-33 0 16 16 0 0 1-33 0 16 16 0 0 1-33 0 16 16 0 0 1-32 0z" fill="#f97316"/><path d="M46.500 588h33v14a16 16 0 0 1-33 0zM112 588h33v14a16 16 0 0 1-33 0zM178 588h32v14a16 16 0 0 1-32 0z" fill="#fff"/><circle cx="66" cy="686" r="9" fill="#ef4444"/><circle cx="86" cy="686" r="9" fill="#22c55e"/><circle cx="106" cy="686" r="9" fill="#f59e0b"/></g>
      <g className={cx('o', 'up', has('walk') && 'on')}><path d="M372 700h56c0 60 70 66 74 116 3 40-20 60-10 104H250c-14-60 40-74 62-112 22-40 60-50 60-108z" fill="#f3d3ae"/><path d="M396 712c0 50 22 66 20 100-2 32-40 50-38 88" stroke="#c2410c" strokeWidth="4" strokeDasharray="2 18" strokeLinecap="round" fill="none"/></g>
      <g className={cx('house', built && 'built', lit && 'lit', saved && 'open')}>
      <g className={cx('line')}><path d="M226 700V474L400 320 574 474V700zM182 494 400 302 618 494v-26L400 277 182 468z"/><path d="M364 700V575h72v125zM266 578h54v66h-54zM480 578h54v66h-54zM289 468h54v66h-54zM457 468h54v66h-54z"/><circle cx="400" cy="401" r="25"/></g>
      <path className={cx('b', 'roof')} d="M496 433V306h44v127zM490 298h56v14h-56z" fill="#c2410c"/>
      <path className={cx('b', 'wall')} d="M226 700V474L400 320 574 474V700z" fill="#f1efec"/>
      <path className={cx('b', 'roof')} d="M182 494 400 302 618 494v-26L400 277 182 468z" fill="#f97316"/>
      <g className={cx('b', 'w')} style={{ '--i': 0 } as React.CSSProperties}><circle cx="400" cy="401" r="26" fill="#262626"/><circle className={cx('glass')} cx="400" cy="401" r="20"/></g>
      {WINDOWS.map(([x, y], i) => <HouseWindow key={i} x={x} y={y} i={i} person={people[i]} />)}
      <g className={cx('b', 'w')} style={{ '--i': 5 } as React.CSSProperties}><path d="M364 700V575h72v125z" fill="#262626"/><path d="M370 700V581h60v119z" fill="#ffe3b3"/><g className={cx('door')}><path d="M370 700V581h60v119z" fill="#f97316"/><path d="M380 595h40v36h-40z" className={cx('glass')}/><path d="M380 644h40v40h-40z" fill="#c2410c"/><circle cx="423" cy="640" r="4" fill="#fff"/></g></g>
      <path className={cx('glow')} d="M370 700h60l70 150H300z" fill="#ffe3b3" opacity=".5"/>
      </g>
      <g className={cx('o', 'd', has('quiet') && 'on')}><path d="M262 418c4-26 34-36 58-26 14 6 22 18 18 30-10 12-66 14-76-4z" fill="#262626"/><path d="M256 404l2-16 11 9 11-8 2 16c2 14-7 20-14 20s-14-7-12-21z" fill="#262626"/><path d="M261 407c3 3 6 3 8 0M272 407c3 3 6 3 8 0" stroke="#f1efec" strokeWidth="2" fill="none"/><path d="M338 420c10 2 16-6 12-16" stroke="#262626" strokeWidth="7" fill="none" strokeLinecap="round"/><g className={cx('zz')} fill="#fff" fontWeight="800" fontFamily="system-ui,sans-serif"><text x="238" y="384" fontSize="24">z</text><text x="216" y="358" fontSize="34">z</text></g></g>
      <g className={cx('o', 'up', has('healthcare') && 'on')}><path d="M650 722V622h130v100z" fill="#fff"/><path d="M640 612h150v14H640z" fill="#d6d6d6"/><path d="M706 636h18v14h14v18h-14v14h-18v-14h-14v-18h14z" fill="#ef4444"/><path d="M702 690h26v32h-26z" fill="#262626"/></g>
      <g className={cx('o', 'up', has('green') && 'on')}><g fill="#15803d"><path d="M70 724h12v30H70zM206 712h12v24h-12zM612 730h12v30h-12z" fill="#7c2d12"/><path d="M76 560l46 90H98l34 80H20l34-80H30zM212 600l34 66h-18l26 54h-84l26-54h-18zM618 580l42 82h-22l32 76H566l32-76h-22z"/></g></g>
      <g className={cx('o', 'pop', has('safety') && 'on')}><circle cx="596" cy="560" r="120" fill="url(#lv-lamp)"/><path d="M592 562h8v170h-8zM582 728h28v8h-28z" fill="#3a3532"/><path d="M580 562l6-34h20l6 34z" fill="#ffe3b3" stroke="#3a3532" strokeWidth="4"/></g>
      <g className={cx('o', 'up', has('cost') && 'on')}><g fill="#fbbf24" stroke="#92400e" strokeWidth="3"><rect x="468" y="732" width="58" height="15" rx="7"/><rect x="471" y="718" width="58" height="15" rx="7"/><rect x="467" y="704" width="58" height="15" rx="7"/><rect x="534" y="732" width="58" height="15" rx="7"/><rect x="531" y="718" width="58" height="15" rx="7"/><rect x="470" y="690" width="58" height="15" rx="7"/></g></g>
      <g className={cx('o', 'l', has('transit') && 'on')}><path d="M-900 862h2400" stroke="#6b4a3b" strokeWidth="5"/><rect x="40" y="742" width="380" height="104" rx="20" fill="#f1efec"/><path d="M40 802h380v24a20 20 0 0 1-20 20H60a20 20 0 0 1-20-20z" fill="#f97316"/><path d="M60 760h64v36H60zM136 760h64v36h-64zM262 760h64v36h-64zM338 760h62v36h-62z" fill="#ffd9a0"/><path d="M210 758h42v88h-42z" fill="#3a3532"/><path d="M231 758v88" stroke="#f1efec" strokeWidth="2"/><circle cx="104" cy="850" r="13" fill="#3a3532" stroke="#8a7468" strokeWidth="4"/><circle cx="356" cy="850" r="13" fill="#3a3532" stroke="#8a7468" strokeWidth="4"/></g>
      <g className={cx('o', 'd', !!built && !saved && 'on')}><path d="M400 262c-22-30-36-46-36-68a36 36 0 0 1 72 0c0 22-14 38-36 68z" fill="#fff"/><circle cx="400" cy="195" r="14" fill="#f97316"/></g>
      <g className={cx('o', 'pop', !!saved && 'on')}><path d="M400 256c-34-26-54-44-54-68 0-32 40-42 54-14 14-28 54-18 54 14 0 24-20 42-54 68z" fill="#f97316" stroke="#fff" strokeWidth="6"/></g>
      </svg>
      <div className={cx('plate', !!label && 'on')}>{label}</div>
    </div>
  )
}

const EXAMPLES: { scene: SceneState; us?: boolean }[] = [
  { scene: { built: true, label: 'Bahnhofstrasse 1, Zürich', priorities: ['transit', 'quiet', 'sun'], people: { adults: 2, children: 0 } } },
  { scene: { built: true, label: '350 5th Ave, New York', priorities: ['grocery', 'safety', 'air'], people: { adults: 1, children: 0 } }, us: true },
  { scene: { built: true, label: 'Rue de Bourg 10, Lausanne', priorities: ['green', 'school', 'walk'], people: { adults: 2, children: 2 } } },
]

/** Plays a few example addresses in turn, beside the sign-up form */
export function ExampleScene({ us }: { us: boolean }) {
  const examples = EXAMPLES.filter(e => us || !e.us)
  const [i, setI] = useState(-1)
  useEffect(() => {
    // Starts as the outline, so the first house is seen being built
    const first = setTimeout(() => setI(0), 300)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => clearTimeout(first)
    const timer = setInterval(() => setI(n => n + 1), 4200)
    return () => { clearTimeout(first); clearInterval(timer) }
  }, [])
  return <Scene {...(i < 0 ? {} : examples[i % examples.length].scene)} />
}
