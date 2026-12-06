import type { Metadata } from "next";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import { pageMetadata } from "@/lib/seo";
import { radonEnabled } from "@/lib/flags";
import { PNNL_ATLAS } from "@/lib/dataCenters";
import { THIRD_PARTY_SERVICES, thirdPartyCountWord } from "@/lib/legal/thirdPartyServices";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: "/privacy",
    title: "Privacy Policy | Liveability",
    description: "How Liveability collects, uses, and protects your personal information.",
  });
}

export default function PrivacyPage() {
  const radon = radonEnabled();
  return (
    <>
      <SiteHeader />
      <div className="mx-auto max-w-3xl px-6 py-16">
        <h1 className="text-3xl font-bold tracking-tight text-white">Privacy Policy</h1>
        <p className="mt-2 text-sm text-[#6b6b6b]">Last updated: December 6, 2026</p>

        <div className="mt-10 space-y-10 text-base leading-relaxed text-[#a0a0a0]">
          <p>
            This policy explains how Liveability (&ldquo;we,&rdquo; &ldquo;us&rdquo;)
            collects, uses, and protects your information, and the choices you have.
            We collect personal information only with your knowledge, and we keep it
            to the minimum the Service needs to work.
          </p>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">What we collect</h2>
            <p>
              You can search addresses and areas and see their full results without an
              account. As a guest we store nothing about you: to keep the Service
              available we limit how many searches can come from one connection, and
              for that we keep only a keyed hash of your IP address (an HMAC with a
              secret key, so it can&apos;t be turned back into the address) together
              with a request count, used for nothing else. An account is only needed to
              save places, get construction watch emails and use AI Match.
            </p>
            <p>
              When you create an account, we store your email address via{" "}
              <a
                href="https://supabase.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#f97316] underline"
              >
                Supabase Auth
              </a>
              . Supabase handles credential storage and authentication — we never see
              or store your password directly.
            </p>
            <p>
              If you save addresses, those addresses, their coordinates and their
              liveability scores at the time of saving are stored in our database against
              your account. Only you can see them — the database itself lets an account
              read only its own saved addresses — and we use them only to show you your
              saved places and, if you turn it on, for construction watch. They stay until
              you remove them, and are deleted when you delete your account. We also record basic server logs (request timestamps, IP
              addresses) as part of normal hosting operations via Vercel.
            </p>
            <p>
              If you use <strong className="text-white">Share</strong> on a report, we create a
              link (liveability.live/r/&hellip;) and store only what is needed to rebuild the
              report: the address found at those coordinates (we look it up on our server,
              so it can differ slightly from what you searched), the coordinates, the
              country, the time the link was created and, if you are signed in, your account&apos;s internal ID (as a
              guest, no ID is stored). The report itself is not stored; it is fetched fresh
              each time the link is opened. Anyone who has the link can open the report,
              without an account, so share it only with people you are happy to show that
              address to. The ID in the link is random, links are not listed anywhere on the
              site or in our sitemap, and the page asks search engines not to index it.
              Apps that show link previews, such as messaging apps, display the address in
              the preview, because it is the page&apos;s title. We use these records only to
              show the shared report — never for advertising. Links expire 12 months after
              they are created and are then deleted automatically. If you are signed in, you
              can delete a link sooner under Shared links on the Saved page; a link made as a
              guest can be deleted sooner by emailing us the link at the address below.
              Deleting your account deletes the links you shared.
            </p>
            <p>
              If you turn on <strong className="text-white">construction watch</strong> for a
              saved address, we store that the watch is on, when we last emailed you about
              it, and a random token used only for its unsubscribe link. Once a day we check
              building-permit notices published in the cantonal official gazettes, and if one
              is within 300 m of a watched address we email you once about it at your
              account email address — what was filed, how far away, and a link to the
              official notice. We record which permits we have emailed you about so you never
              get the same one twice. The permit details we keep are only the project type,
              the address of the works, the publication date and the link to the notice; the
              notices name the applicants, but we never store or show those names. Permit
              records are deleted after about a year, when the gazettes take the notices
              down. We use your email for these alerts only — no newsletters, nothing
              shared. Every alert has a one-click link to stop watching that address, and you
              can switch any watch off in your saved addresses at any time.
            </p>
            <p>
              If you send feedback from the dashboard, we store your message, the part
              of the dashboard you sent it from, the time, and your account ID so we can
              follow up. Only we can read it — it is not visible to other users, and you
              cannot edit it after sending.
            </p>
            <p>
              If you enter your household income, marital status and household size for
              the Monthly Budget, they stay in your browser tab (session storage, deleted
              when you close the tab). We never save them to our database or with your
              saved addresses, and never log them. To calculate income tax, your income
              rounded to the nearest CHF 5,000 is sent — with the commune, marital status
              and number of children, but nothing that identifies you — to the Swiss
              Federal Tax Administration&apos;s public tax calculator. Its answer is cached
              for up to 30 days so others in the same bracket and commune get it without
              a new request; that cache holds no account or other personal link.
            </p>
            <p>
              For US addresses, the Monthly Budget is calculated on our server from
              published tax tables: your income, filing status and household size are
              sent only in the body of an encrypted request, used for that calculation,
              and neither stored nor logged nor sent to any third party. Only the
              address&apos;s coordinates are used to look up the state and the HUD Fair
              Market Rent.
            </p>
            <p>
              Before the US launch we ran a waitlist. It is now closed and takes no new
              signups. For people who joined, we hold the email address, the US city and
              state they were moving to, anything they wrote under &ldquo;What matters
              most to you?&rdquo;, the time, and the country the request came from (taken
              from the IP address by our host, Vercel). We use the email for one purpose
              only: to send a single message that Liveability has launched in the US. It
              is never shared with anyone, never added to other mailing lists, and is
              readable only by us. We delete the waitlist once that message has been
              sent; to be removed sooner, email us at the address below.
            </p>
            <p>
              We use Vercel Web Analytics to count page views in aggregate. It records
              the page visited, the referring site, and your country, browser, and
              device type. It sets no cookies, writes nothing to your browser, and is
              not linked to your account; Vercel identifies a visit using a hash of the
              request that is discarded within 24 hours.
            </p>
            <p>
              To improve the product we use{" "}
              <a
                href="https://posthog.com/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#f97316] underline"
              >
                PostHog
              </a>
              , hosted in its EU cloud (Frankfurt) and reached through our own domain
              (liveability.live/ingest). It records which pages you visit and a
              fixed set of product events — for example that a search finished, a metric
              was opened, the amenity radius changed, an address was saved, a report was shared
              or a shared report was opened, or a comparison was viewed. Those events carry
              no personal data: never the address you searched, saved or shared, your email,
              or any income or household value. The share events carry only the country (CH
              or US). Page views record the page&apos;s web address without its query string;
              for a shared report that includes the link&apos;s random ID, but we replace the
              page title, which names the address. If you are signed
              in, events are linked to your account&apos;s internal ID (not your email) so we
              can see how one person moves through the product. PostHog also records
              session replays — a reconstruction of how the page changed while you used
              it. In replays every text field is masked, the income field is not recorded
              at all, the text of the Monthly Budget and of AI Match answers is masked, as
              are the addresses you search, save or share (in search suggestions, results,
              your saved addresses and shared links, and shared reports), maps are left out
              of replays entirely, and request contents are not captured, so your income is never captured in any
              form. PostHog runs cookieless: it sets no cookies and writes nothing to your
              browser&apos;s storage, so a new visit starts anonymous. If your browser
              sends Do Not Track or Global Privacy Control, PostHog records nothing.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Cookies</h2>
            <p>
              We set one cookie: the authentication session cookie created by Supabase
              when you sign in. It is strictly necessary to keep you signed in, and no
              cookie is set at all until you do. We do not use analytics, advertising,
              or tracking cookies. The only other things kept in your browser are the
              Monthly Budget household you enter and, if you dismiss the &ldquo;Now live
              in the US&rdquo; note, a flag to keep it hidden — both in the tab&apos;s
              session storage — and, only if you click &ldquo;Create free account&rdquo; or
              &ldquo;Log in&rdquo; while saving a place or turning on a construction watch
              as a guest, one local storage entry naming that address or area, so we can
              finish it once you&apos;re signed in. It is deleted as soon as that&apos;s done,
              or after a day, and is never sent to our database.
            </p>
            <p>
              {thirdPartyCountWord()} third-party services run in, or are contacted by, your
              browser:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              {THIRD_PARTY_SERVICES.map(svc => (
                <li key={svc.id}>
                  <span className="text-white">{svc.name}</span> — {svc.summary}
                </li>
              ))}
            </ul>
            <p>
              We verified that none of them sets a cookie of its own; the only cookie is the
              sign-in cookie above. See our{" "}
              <Link href="/cookie-policy" className="text-[#f97316] underline">
                Cookie Policy
              </Link>{" "}
              for the full detail.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">How we use your information</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Provide and operate the Service, including generating scores</li>
              <li>Show your saved addresses to you, and a shared report to anyone who has
                its link</li>
              <li>Authenticate your account and keep it secure</li>
              <li>Apply rate limits so the Service stays available: per account when
                you&apos;re signed in, and per connection for guests (and for the
                account-free unsubscribe link in construction watch emails), where the IP
                address is stored only as a keyed hash</li>
              <li>Understand, in aggregate, which pages are used, to improve them</li>
              <li>
                Study how people use the product, through PostHog events and session
                replays, to find and fix what is confusing
              </li>
              <li>Read the feedback you send, and respond to your questions or requests</li>
              <li>Email you once about the US launch, if you joined the waitlist before it closed</li>
              <li>Email you about new building permits near addresses you chose to watch</li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">What we do not do</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>We do not sell your personal information.</li>
              <li>We do not run ads or share data with ad networks.</li>
              <li>
                We do not track you across sites, and our analytics is used only to
                improve the product — never for advertising or profiling. Both Vercel
                Web Analytics and PostHog run without cookies, as described above.
              </li>
              <li>
                We do not store the full details of every address you search — only
                addresses you explicitly save.
              </li>
            </ul>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Third-party data sources</h2>
            <p>
              To generate liveability scores, we send location coordinates (not your
              personal information) to public and third-party data providers:
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Swiss Federal Office for the Environment (FOEN / BAFU) — air quality and sonBASE noise data</li>
              <li>Open-Meteo — air quality, as a fallback when the federal data has no reading</li>
              <li>Federal Office of Topography swisstopo — commune boundaries</li>
              <li>Swiss Federal Statistical Office (FSO) — canton-level crime statistics</li>
              <li>transport.opendata.ch — public transport stations and departures</li>
              <li>OpenStreetMap — nearby amenities</li>
              <li>Google Maps Platform — geocoding and rooftop sunlight modelling, and, when a
                share link is made for a US address, looking up the address at its
                coordinates</li>
              <li>Google News — recent local news, searched by the commune or area name (or, when the commune isn&apos;t known, the searched address), never with anything about you</li>
              <li>
                Swiss Federal Tax Administration (ESTV) — income tax for the Monthly Budget, as
                described above. Health insurance premiums come from Federal Office of Public
                Health (FOPH) regional averages we import, so no request is sent for them
              </li>
              <li>
                geodienste.ch (the cantons&apos; shared geodata platform) — cantonal hazard
                maps and cadastres of contaminated sites, for the Risks section
              </li>
              <li>
                geo.admin.ch — the federal cadastres of contaminated sites for railway,
                civil airfield and military land, swisstopo&apos;s address search to
                place building-permit notices on the map, and the federal building register
                to look up the address at a point&apos;s coordinates when a share link is made
                for a Swiss address
              </li>
              <li>
                Federal hazard maps, queried through geo.admin.ch, for the Risks section: FOEN
                (overland flow, seismic zones and subsoil, windstorm) and MeteoSwiss (hail
                hazard)
              </li>
              {radon && (
                <li>
                  Federal Office of Public Health (FOPH / BAG) — the radon map, queried through
                  geo.admin.ch
                </li>
              )}
              <li>
                amtsblattportal.ch (operated by SECO) — building-permit notices from the
                cantonal official gazettes, for construction watch. We only read from it;
                nothing about you is sent.
              </li>
              <li>
                For US addresses: the US Census Bureau (census geographies), AirNow and the
                EPA Air Quality System (air quality), the National Weather Service (alerts
                and heat), the Bureau of Transportation Statistics (noise), the National
                Laboratory of the Rockies (sunlight), FEMA (flood zones and the National
                Risk Index, including wildfire), the EPA (Facility Registry Service sites and
                the Smart Location Database walkability index), the Mobility Database
                (transit agencies), the National Center for Education Statistics (schools),
                the USDA Food Access Research Atlas, and the CDC (PLACES health estimates and
                the Social Vulnerability Index), the FBI Crime Data Explorer, HUD Fair Market
                Rents and the Census Bureau&apos;s American Community Survey. Broadband,
                upward-mobility (Opportunity Atlas), income tax and data-center figures come
                from tables we build from public data, so no request is sent for them; the
                data centers come from the PNNL IM3 Data Center Atlas (
                <a href={PNNL_ATLAS.url} target="_blank" rel="noopener noreferrer" className="text-[#f97316] underline">
                  Data Center Atlas
                </a>{" "}
                &copy; Pacific Northwest National Laboratory (IM3), licensed under{" "}
                <a href={PNNL_ATLAS.licenceUrl} target="_blank" rel="noopener noreferrer" className="text-[#f97316] underline">
                  {PNNL_ATLAS.licence}
                </a>
                , {PNNL_ATLAS.version})
              </li>
            </ul>
            <p>
              These queries are about locations, not about you personally. Each
              provider operates under its own privacy policy, which we do not control.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">AI Match</h2>
            <p>
              If you use the AI Match feature, the lifestyle description you write is
              sent to Anthropic&apos;s API to generate area recommendations. Send only
              what you are comfortable sharing — avoid including sensitive personal
              details. We do not attach your name or email to that request, and the
              text is not used to train models.
            </p>
            <p>
              If you have entered a Monthly Budget household, AI Match also sends the
              budget estimates derived from it for each area (monthly tax, health
              insurance or FICA, social contributions, rent and what is left over) so it
              can answer questions about tax and take-home pay. Your income itself is not
              included in that request.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">How we share information</h2>
            <p>
              We do not sell your personal information. We rely on service providers
              to operate the Service — Vercel for hosting and analytics, Supabase for authentication
              and database, PostHog (EU) for product analytics and session replays,
              Resend for sending construction-watch emails (it receives your email address
              and the alert&apos;s content), and Anthropic for the AI Match feature — and they may
              process information on our behalf. If you enter a Monthly Budget household for a
              Swiss address, the Swiss Federal Tax Administration (ESTV) receives your income
              rounded to the nearest CHF 5,000, with the commune, marital status and number of
              children, to calculate the tax; nothing that identifies you is sent with it. We may also disclose information
              where required by law, to enforce our terms, or to protect the rights
              and safety of our users or the public.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Your choices and rights</h2>
            <p>
              You can delete your account at any time from the Settings page, which
              removes your saved addresses, the links you shared, any feedback you sent, and your account
              data, including your construction watches and the record of alerts we sent
              you. To stop a single watch, use the link in any alert or the switch on
              the saved address. To leave the US waitlist, email us and we will delete your entry.
              To delete a shared link, use Shared links on the Saved page, or email us the
              link and we will delete it.
              You can also request
              access to, correction of, or deletion of your personal information by
              contacting us. You can control cookies through your browser settings,
              though you will not be able to stay signed in without the session
              cookie. Depending on where you live — including under the Swiss Federal
              Act on Data Protection and the EU GDPR — you may have additional rights
              over your personal data, and we will honour applicable legal
              requirements.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Data retention and security</h2>
            <p>
              We retain personal information only as long as needed to provide the
              Service or as required by law. PostHog events and session replays are kept
              according to our PostHog plan&apos;s retention period and then deleted, and
              you can ask us to delete those linked to your account. Saved addresses are readable only by the
              account that created them, enforced at the database level, and are kept until
              you remove them or delete your account. Shared links expire 12 months
              after they are created and are deleted within a day of expiring, or sooner if
              you delete them. Their records can be
              read only by our server, not directly by any visitor or account. We rely on
              reputable providers to store data securely, but no method of
              transmission or storage is completely secure, and we cannot guarantee
              absolute security.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Children&apos;s privacy</h2>
            <p>
              Liveability is intended for adults and is not directed at children. We
              do not knowingly collect personal information from children.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Changes to this policy</h2>
            <p>
              We may update this policy from time to time. Changes take effect when
              posted here, and the &ldquo;last updated&rdquo; date above will change.
              Please revisit this page periodically.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-white">Contact</h2>
            <p>
              Questions about this policy? Reach out at{" "}
              <span className="text-white">tino.rosenkrantz@gmail.com</span>.
            </p>
          </section>
        </div>
      </div>
    </>
  );
}
