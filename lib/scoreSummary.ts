// The one-line wording beside the Liveability Score, Swiss and US. No imports,
// so it can be checked on its own (scripts/verify-score-summary.ts).

export interface SummaryMetric {
  /** Reads after an adjective: "air quality", "transit access" */
  label: string
  score: number
  /**
   * Noise only: the level its card shows. The noise SCORE is inverted (low
   * score = loud), so it is worded from the level, never as "low noise".
   */
  noiseLevel?: string | null
}

// Agrees with the cards' badges (qualityLabel: Good from 70, Fair from 40, else Poor)
function adjective(score: number): string {
  if (score >= 80) return 'Excellent'
  if (score >= 70) return 'Strong'
  if (score >= 60) return 'Fair'
  if (score >= 40) return 'Moderate'
  if (score >= 30) return 'Weak'
  return 'Low'
}

function noisePhrase(score: number, level: string): string {
  if (level === 'Loud') return 'High noise levels'
  if (level === 'Moderate') return 'Moderate noise levels'
  return score >= 90 ? 'Very quiet' : 'Quiet'
}

export function metricPhrase(m: SummaryMetric): string {
  return m.noiseLevel ? noisePhrase(m.score, m.noiseLevel) : `${adjective(m.score)} ${m.label}`
}

/** The best metric, and the weakest when it is below 60 */
export function bestAndWorst(metrics: SummaryMetric[]): string[] {
  if (!metrics.length) return []
  const sorted = [...metrics].sort((a, b) => b.score - a.score)
  const best = sorted[0], worst = sorted[sorted.length - 1]
  return worst !== best && worst.score < 60 ? [metricPhrase(best), metricPhrase(worst)] : [metricPhrase(best)]
}

// ─── what the score leaves out ───────────────────────────────────────────────

export type MissingReason =
  | 'temporarily unavailable'
  | 'not available for this canton'
  | 'not mapped here'
  | 'no data here'

export interface MissingInput { label: string; reason: MissingReason }

/** Fewer than half of the score's weight could be measured */
export const NOT_ENOUGH_DATA = 'Not enough data for a score'

/** "Not included: a, b (temporarily unavailable); c (not available for this canton)" */
export function notIncludedLine(missing: MissingInput[]): string | null {
  if (!missing.length) return null
  const byReason = new Map<MissingReason, string[]>()
  for (const m of missing) byReason.set(m.reason, [...(byReason.get(m.reason) ?? []), m.label])
  return `Not included: ${[...byReason].map(([reason, labels]) => `${labels.join(', ')} (${reason})`).join('; ')}`
}
