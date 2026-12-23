import type { ReactNode } from 'react'
import CoverageNote, { BrowseKind } from '@/components/CoverageNote'
import UsLiveBanner from '@/components/UsLiveBanner'
import type { HomeStop } from '@/lib/analytics'
import { usEnabled } from '@/lib/flags'
import { METRIC_COPY } from '@/lib/metricCopy'
import Home3DCta from './Home3DCta'
import Home3DShell from './Home3DShell'
import styles from './home3d.module.css'

// The 3D scroll homepage (HOMEPAGE_3D in lib/flags.ts, or ?home=3d). All text is rendered
// here on the server; Home3DShell adds the scene behind it. The sections must
// stay in the same order as the stops in scene.ts and HOME_STOPS.

function Stop({ id, right, hero, children }: { id: HomeStop; right?: boolean; hero?: boolean; children: ReactNode }) {
  return (
    <section id={id} data-stop className={[styles.section, right && styles.right, hero && styles.hero].filter(Boolean).join(' ')}>
      <div className={styles.pin}>
        <div data-panel className={styles.panel}>{children}</div>
      </div>
    </section>
  )
}

function Metric({ name, children }: { name: string; children?: ReactNode }) {
  return <div><dt>{name}</dt>{children && <dd>{children}</dd>}</div>
}

export default function HomePage3D() {
  const us = usEnabled()
  const source = (metric: keyof typeof METRIC_COPY) => us ? METRIC_COPY[metric].both : METRIC_COPY[metric].desc
  // Only worth saying while there is another country it could mean
  const swissOnly = us ? 'Switzerland' : null

  return (
    <Home3DShell>
      <div>
        <Stop id="start" hero>
          {/* US visitors only, while US coverage is on; renders nothing otherwise */}
          <div className={styles.banner}><UsLiveBanner /></div>
          <div className={styles.pill}>Free to use</div>
          <h1>Find where<br />to live.</h1>
          <p className={styles.cover}><CoverageNote /></p>
          <p>Rent is one number. Your quality of life is many.</p>
          <Home3DCta place="hero" />
        </Stop>

        <Stop id="crumble">
          <h2>A listing only shows you the front.</h2>
          <p>A price, some photos, a floor plan. It leaves out the noise, the air and the flood map.</p>
        </Stop>

        <Stop id="path">
          <h2>The rest is public. It’s just scattered.</h2>
          <p>Air, noise, schools, crime and hazards each sit with a different source. Liveability puts them together for the address you search.</p>
        </Stop>

        <Stop id="air">
          <h2>What you’ll breathe and hear</h2>
          <dl>
            <Metric name="Air quality">{source('airQuality')}</Metric>
            <Metric name="Noise">{source('noise')}</Metric>
            <Metric name="Sunlight">{source('sunlight')}</Metric>
            <Metric name="Green space and parks">{source('greenSpace')}</Metric>
          </dl>
        </Stop>

        <Stop id="around" right>
          <h2>How you’ll get around</h2>
          <dl>
            <Metric name="Transit access">{source('transit')}</Metric>
            <Metric name="Walkability">{source('walkability')}</Metric>
            <Metric name="Parking">{source('parking')}</Metric>
          </dl>
        </Stop>

        <Stop id="daily">
          <h2>What’s within reach</h2>
          <p>Counted around the address, with the nearest ones on a map.</p>
          <dl className={styles.two}>
            <Metric name="Groceries" />
            <Metric name="Schools" />
            <Metric name="Healthcare" />
            <Metric name="Community snapshot" />
            <Metric name="Dining and cafes">{swissOnly}</Metric>
            <Metric name="Libraries">{swissOnly}</Metric>
            <Metric name="Banks and ATMs">{swissOnly}</Metric>
            <Metric name="Places of worship">{swissOnly}</Metric>
          </dl>
        </Stop>

        <Stop id="risks" right>
          <h2>What could go wrong</h2>
          <dl>
            <Metric name="Natural hazards and polluted sites">{source('risks')}</Metric>
            <Metric name="Safety and crime">{source('crime')}</Metric>
            <Metric name="Construction Watch">{source('construction')}</Metric>
          </dl>
        </Stop>

        <Stop id="money">
          <h2>What a month really costs</h2>
          <p>
            {us
              ? 'Rent is only part of it. The monthly budget adds tax, and in Switzerland health insurance, for your own household, in CHF or US$.'
              : 'Rent is only part of it. The monthly budget adds tax and health insurance, for your own household.'}
          </p>
        </Stop>

        <Stop id="sources" right>
          <h2>Every number names its source</h2>
          <p>
            {us
              ? 'Open any metric to see where it comes from, and whether it describes your address, your neighbourhood or a wider area.'
              : 'Open any metric to see where it comes from, and whether it describes your address or a wider area.'}
          </p>
        </Stop>

        <Stop id="home">
          <h2>Ready to find home?</h2>
          <p><BrowseKind />. It’s free.</p>
          <Home3DCta place="footer" />
        </Stop>
      </div>
    </Home3DShell>
  )
}
