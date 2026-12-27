"use client"

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { Train, Bus, ShoppingCart, Hospital, Pill, GraduationCap, BookOpen, TreePine, Landmark, MapPin, LucideIcon } from 'lucide-react'
import { NearestEssentials as NearestEssentialsType } from '@/lib/types'
import { formatDistance } from '@/lib/format'
import { MetricKey } from '@/lib/metricInfo'
import { RetryButton } from './RetrySource'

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
          <MapPin size={14} style={{ color: '#f97316' }} />
          <h3 className="text-white font-bold text-sm">Nearest Essentials</h3>
        </div>
        {data.status === 'error' ? (
          <div className="flex flex-col items-start gap-2 mt-2">
            <p className="text-lg font-bold leading-snug" style={{ color: '#a0a0a0' }}>Temporarily unavailable</p>
            <p className="text-xs" style={{ color: '#a0a0a0' }}>OpenStreetMap didn&apos;t answer, so we can&apos;t say what is nearest.</p>
            <RetryButton source="nearest" label="Nearest Essentials" />
          </div>
        ) : <>
        <p className="text-xs mb-4" style={{ color: '#a0a0a0' }}>
          Closest to this address regardless of search radius (up to {data.searchRadiusKm}km)
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-1.5">
          {ESSENTIAL_CATEGORIES.map(cat => {
            const item = data[cat.key]
            const Icon = cat.icon
            return (
              <div
                key={cat.key}
                className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
                style={{ backgroundColor: '#0f0f0f' }}
              >
                <Icon size={14} className="shrink-0" style={{ color: '#f97316' }} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium" style={{ color: '#a0a0a0' }}>{cat.label}</div>
                  <div className="text-white text-sm font-medium truncate leading-tight mt-0.5">
                    {item
                      ? (item.name ?? cat.label)
                      : <span style={{ color: '#a0a0a0' }}>Not found within {data.searchRadiusKm}km</span>
                    }
                  </div>
                </div>
                {item && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-xs font-semibold tabular-nums" style={{ color: '#f97316' }}>
                      {formatDistance(item.distanceKm)}
                    </span>
                    <button
                      onClick={() => setOpen(cat)}
                      aria-label={`Map: ${cat.label}`}
                      className="text-xs px-2 py-0.5 rounded-md font-medium transition-colors hover:text-white"
                      style={{ backgroundColor: '#2a2a2a', color: '#a0a0a0', border: '1px solid #3a3a3a' }}
                    >
                      Map
                    </button>
                  </div>
                )}
              </div>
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
              legend={[{ color: '#f97316', label: 'Your address' }, { color: '#ef4444', label: open.label }]}
            />
          }
          sources={[{ label: 'OpenStreetMap', url: 'https://www.openstreetmap.org/copyright' }]}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}
