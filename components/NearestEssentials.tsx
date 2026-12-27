"use client"

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Train, Bus, ShoppingCart, Hospital, Pill, GraduationCap, BookOpen, TreePine, Landmark, MapPin, LucideIcon } from 'lucide-react'
import { NearestEssentials as NearestEssentialsType } from '@/lib/types'
import { formatDistance } from '@/lib/format'
import { MetricKey } from '@/lib/metricInfo'
import { RetryButton } from './RetrySource'
import { ACCENT, MUTED } from '@/lib/colors'

const MetricInfoModal = dynamic(() => import('./MetricInfoModal'), { ssr: false })
const MetricInfoMap = dynamic(() => import('./MetricInfoMap'), { ssr: false })

interface Category {
  key: keyof Omit<NearestEssentialsType, 'searchRadiusKm' | 'status'>
  label: string
  icon: LucideIcon
  metricKey: MetricKey
}

export const ESSENTIAL_CATEGORIES: Category[] = [
  { key: 'trainStation', label: 'Train Station', icon: Train,       metricKey: 'transit' },
  { key: 'busStop',      label: 'Bus Stop',      icon: Bus,         metricKey: 'transit' },
  { key: 'grocery',      label: 'Grocery',       icon: ShoppingCart, metricKey: 'grocery' },
  { key: 'hospital',     label: 'Hospital',      icon: Hospital,    metricKey: 'healthcare' },
  { key: 'pharmacy',     label: 'Pharmacy',      icon: Pill,        metricKey: 'healthcare' },
  { key: 'school',       label: 'School',        icon: GraduationCap, metricKey: 'school' },
  { key: 'library',      label: 'Library',       icon: BookOpen,    metricKey: 'library' },
  { key: 'park',         label: 'Park or garden',          icon: TreePine,    metricKey: 'green' },
  { key: 'bank',         label: 'Bank / ATM',    icon: Landmark,    metricKey: 'bank' },
]

interface Props {
  data: NearestEssentialsType
  center: { lat: number; lng: number }
}

export default function NearestEssentials({ data, center }: Props) {
  const [open, setOpen] = useState<Category | null>(null)
  const openItem = open && data[open.key]

  return (
    <>
      <div
        className="rounded-2xl border p-5"
        style={{ backgroundColor: '#1a1a1a', borderColor: '#2a2a2a' }}
      >
        <div className="flex items-center gap-2 mb-1">
          <MapPin size={14} style={{ color: ACCENT }} />
          <h3 className="text-white font-bold text-sm">Nearest Essentials</h3>
        </div>
        {data.status === 'error' ? (
          <div className="flex flex-col items-start gap-2 mt-2">
            <p className="text-lg font-bold leading-snug" style={{ color: '#a0a0a0' }}>Temporarily unavailable</p>
            <p className="text-sm" style={{ color: '#a0a0a0' }}>OpenStreetMap didn&apos;t answer, so we can&apos;t say what is nearest.</p>
            <RetryButton source="nearest" label="Nearest Essentials" />
          </div>
        ) : <>
        <p className="text-sm mb-4" style={{ color: '#a0a0a0' }}>
          Closest to this address regardless of search radius (up to {data.searchRadiusKm}km)
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-1.5">
          {ESSENTIAL_CATEGORIES.map(cat => {
            const item = data[cat.key]
            const Icon = cat.icon
            const row = 'flex items-center gap-3 px-3 py-2.5 rounded-xl text-left'
            const content = <>
              <Icon size={14} className="shrink-0" style={{ color: ACCENT }} />
              <span className="flex-1 min-w-0">
                <span className="block text-note font-medium" style={{ color: MUTED }}>{cat.label}</span>
                <span className="text-white text-sm font-medium leading-snug mt-0.5 line-clamp-2 break-words">
                  {item
                    ? (item.name ?? cat.label)
                    : <span style={{ color: MUTED }}>Not found within {data.searchRadiusKm}km</span>
                  }
                </span>
              </span>
            </>
            if (!item) return <div key={cat.key} className={row} style={{ backgroundColor: '#0f0f0f' }}>{content}</div>
            // The whole row opens the map: "Map" alone was too small to tap
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setOpen(cat)}
                className={`${row} group min-h-[44px] border border-transparent transition-colors hover:border-accent`}
                style={{ backgroundColor: '#0f0f0f' }}
              >
                {content}
                <span className="flex flex-col items-end shrink-0">
                  <span className="text-note font-semibold tabular-nums" style={{ color: ACCENT }}>
                    {formatDistance(item.distanceKm)}
                  </span>
                  <span className="text-note font-medium text-muted underline underline-offset-2 transition-colors group-hover:text-white">Map</span>
                </span>
              </button>
            )
          })}
        </div>
        </>}
      </div>

      {open && openItem && (
        <MetricInfoModal
          metricKey={open.metricKey}
          title={`Nearest: ${open.label.toLowerCase()}`}
          detail={<p><strong className="text-white">{openItem.name ?? open.label}</strong> is {formatDistance(openItem.distanceKm)} from this address in a straight line.</p>}
          map={
            <MetricInfoMap
              center={center}
              centerLabel="Your address"
              markers={[{ name: openItem.name ?? open.label, distanceKm: openItem.distanceKm, lat: openItem.lat, lng: openItem.lng, category: open.label, markerColor: '#ef4444' }]}
              legend={[{ color: ACCENT, label: 'Your address' }, { color: '#ef4444', label: open.label }]}
            />
          }
          sources={[{ label: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' }]}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
