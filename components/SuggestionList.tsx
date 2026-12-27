"use client"

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { MapPin } from 'lucide-react'
import { panelMotion } from './motion'
import type { PlaceSuggestion } from '@/lib/usePlaceSuggestions'
import { SENSITIVE_TEXT } from '@/lib/analytics'
import { ACCENT, MUTED } from '@/lib/colors'

interface Props {
  /** The listbox id; options get `${id}-opt-${i}` (for aria-activedescendant) */
  id: string
  show: boolean
  suggestions: PlaceSuggestion[]
  active: number
  onPick: (s: PlaceSuggestion) => void
  onHover: (i: number) => void
  /** Shown under the list: Google requires this attribution for Places results shown without a Google map */
  attribution?: boolean
}

/** The dropdown under a search box. Place it inside a `relative` wrapper. */
export default function SuggestionList({ id, show, suggestions, active, onPick, onHover, attribution = true }: Props) {
  const reduce = useReducedMotion()
  return (
    <AnimatePresence>
      {show && suggestions.length > 0 && (
        <motion.div
          key="list"
          className="absolute left-0 right-0 top-full mt-1 rounded-xl overflow-hidden z-20 origin-top"
          style={{ backgroundColor: '#1a1a1a', border: '1px solid #2a2a2a', boxShadow: '0 8px 24px rgba(0,0,0,0.4)' }}
          {...panelMotion(reduce)}
        >
          {/* Suggestions are addresses: masked in session replays */}
          <ul id={id} role="listbox" className={SENSITIVE_TEXT}>
            {suggestions.map((s, i) => (
              <li
                key={s.id}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: it fires before the input's blur closes the list
                onMouseDown={e => { e.preventDefault(); onPick(s) }}
                onMouseEnter={() => onHover(i)}
                className="px-4 py-2.5 cursor-pointer flex items-center gap-2.5"
                style={{ backgroundColor: i === active ? '#2a2a2a' : 'transparent' }}
              >
                <MapPin size={13} className="shrink-0" style={{ color: ACCENT }} />
                <span className="min-w-0 truncate">
                  <span className="text-sm text-white">{s.main}</span>
                  {s.secondary && <span className="text-xs ml-1.5" style={{ color: MUTED }}>{s.secondary}</span>}
                </span>
              </li>
            ))}
          </ul>
          {attribution && (
            <p className="px-4 py-1.5 text-[10px] text-right" style={{ color: MUTED, borderTop: '1px solid #2a2a2a' }}>
              Google Maps
            </p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
