/**
 * Checks the wording beside the Liveability Score (lib/scoreSummary.ts): a
 * low noise score must read as loud, a high one as quiet.
 *
 *   npx tsx scripts/verify-score-summary.ts
 */
import assert from 'node:assert/strict'
import { bestAndWorst, metricPhrase, notIncludedLine } from '../lib/scoreSummary'

// Level thresholds of the noise cards: app/api/noise/route.ts and noiseLevel in lib/usMetrics.ts
const swissLevel = (s: number) => (s >= 80 ? 'Quiet' : s >= 50 ? 'Moderate' : 'Loud')
const usLevel = (s: number) => (s >= 70 ? 'Quiet' : s >= 40 ? 'Moderate' : 'Loud')

const cases: Array<[number, string, string]> = [
  [10, 'High noise levels', 'High noise levels'],
  [40, 'High noise levels', 'Moderate noise levels'],
  [70, 'Moderate noise levels', 'Quiet'],
  [95, 'Very quiet', 'Very quiet'],
]
for (const [score, ch, us] of cases) {
  const inCh = metricPhrase({ label: 'noise', score, noiseLevel: swissLevel(score) })
  const inUs = metricPhrase({ label: 'noise', score, noiseLevel: usLevel(score) })
  console.log(`noise ${score}: Swiss "${inCh}", US "${inUs}"`)
  assert.equal(inCh, ch)
  assert.equal(inUs, us)
}

assert.deepEqual(
  bestAndWorst([{ label: 'air quality', score: 60 }, { label: 'transit access', score: 100 }, { label: 'noise', score: 24, noiseLevel: 'Loud' }]),
  ['Excellent transit access', 'High noise levels'])
// Even the best metric isn't called good when its card says Poor
assert.deepEqual(bestAndWorst([{ label: 'walkability', score: 20 }]), ['Low walkability'])

assert.equal(notIncludedLine([]), null)
assert.equal(
  notIncludedLine([{ label: 'natural hazards', reason: 'temporarily unavailable' }, { label: 'contaminated sites', reason: 'temporarily unavailable' }]),
  'Not included: natural hazards, contaminated sites (temporarily unavailable)')
assert.equal(
  notIncludedLine([{ label: 'natural hazards', reason: 'not available for this canton' }, { label: 'contaminated sites', reason: 'temporarily unavailable' }]),
  'Not included: natural hazards (not available for this canton); contaminated sites (temporarily unavailable)')
console.log('ok')
