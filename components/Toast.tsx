"use client"

// A short confirmation at the bottom of the screen ("Address saved"). Anything
// can call notify(); <ToastHost /> on the page shows it for a few seconds.

import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check } from 'lucide-react'
import { panelMotion } from './motion'

const EVENT = 'lv:toast'
const SHOW_MS = 3500

export function notify(text: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: text }))
}

export function ToastHost() {
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const onToast = (e: Event) => setToast({ text: (e as CustomEvent<string>).detail, id: Date.now() })
    window.addEventListener(EVENT, onToast)
    return () => window.removeEventListener(EVENT, onToast)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), SHOW_MS)
    return () => clearTimeout(t)
  }, [toast])

  return (
    <div className="fixed inset-x-0 bottom-[calc(1.25rem+env(safe-area-inset-bottom))] z-50 flex justify-center pointer-events-none px-4">
      <AnimatePresence>
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            className="rounded-full px-4 py-2.5 text-sm font-semibold text-white flex items-center gap-2 shadow-2xl"
            style={{ backgroundColor: '#1a1a1a', border: '1px solid #22c55e66' }}
            {...panelMotion(reduce)}
          >
            <Check size={15} style={{ color: '#22c55e' }} />
            {toast.text}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
