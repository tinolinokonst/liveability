"use client"

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'

export interface MoreAction {
  label: string
  icon: LucideIcon
  onClick: () => void
}

/** The less-used report actions, behind one button on phones (sm and up shows them as buttons) */
export default function MoreMenu({ actions, className = '' }: { actions: MoreAction[]; className?: string }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!actions.length) return null
  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="px-4 py-2 rounded-lg text-sm font-semibold text-white transition-all inline-flex items-center gap-1.5"
        style={{ backgroundColor: '#2a2a2a', border: '1px solid #3a3a3a' }}
      >
        More <ChevronDown size={14} />
      </button>
      {open && (
        // Over the report map (z-index 1000 inside its own isolated box) and the sticky nav
        <div
          className="absolute right-0 top-full z-20 mt-1 flex w-60 flex-col rounded-xl p-1"
          style={{ backgroundColor: '#1a1a1a', border: '1px solid #3a3a3a', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}
        >
          {actions.map(a => (
            <button
              key={a.label}
              type="button"
              onClick={() => { setOpen(false); a.onClick() }}
              className="flex items-center gap-2 rounded-lg px-3 py-3 text-left text-sm font-semibold text-white transition-colors hover:bg-[#2a2a2a]"
            >
              <a.icon size={14} className="shrink-0" /> {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
