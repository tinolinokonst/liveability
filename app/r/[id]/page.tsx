import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import SharedReport from '@/components/SharedReport'
import { usEnabled } from '@/lib/flags'
import { pageMetadata } from '@/lib/seo'
import { getSharedReport } from '@/lib/sharedReports'

// A shared report: the public, read-only link made by the Share button
// (app/api/share). The row is loaded here, server side, with the service
// role; the report itself is fetched live in the browser, like Address Search.

type Props = { params: Promise<{ id: string }> }

async function load(id: string) {
  const report = await getSharedReport(id)
  // US links stop resolving if US coverage is switched off
  if (!report || (report.country === 'US' && !usEnabled())) return null
  return report
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params
  const report = await load(id)
  if (!report) return { title: 'Report not found — Liveability', robots: { index: false } }
  const title = `Liveability report: ${report.address}`
  return {
    ...pageMetadata({
      path: `/r/${id}`,
      title,
      description: `${title}. Air quality, transit, safety, natural hazards and monthly costs from official public data.`,
    }),
    // Previews in WhatsApp and iMessage, but kept out of search results:
    // these are someone's addresses
    robots: { index: false, follow: true },
  }
}

export default async function SharedReportPage({ params }: Props) {
  const { id } = await params
  const report = await load(id)
  if (!report) notFound()
  return <SharedReport report={report} />
}
