import type { Metadata } from "next";
import { headers } from "next/headers";
import HomePage from "@/components/HomePage";
import HomeVariantSwitch from "@/components/HomeVariantSwitch";
import HomePage3D from "@/components/home3d/HomePage3D";
import type { HomeVariant } from "@/lib/analytics";
import { homepage, homepageMode } from "@/lib/flags";
import { coverageName, pageMetadata } from "@/lib/seo";

// A function rather than a constant so the coverage follows US_ENABLED
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: "/",
    title: "Liveability — Find where to live",
    description: `Address-level scores for air quality, walkability, transit, safety, schools, natural hazards and monthly costs, from official public data. Currently available for ${coverageName()}.`,
  });
}

// HOMEPAGE_3D picks the page (in "ab" at random); ?home=3d and ?home=classic
// preview either one.
// The canonical stays "/" in every case (generateMetadata above).
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { home } = await searchParams;
  const { variant, overridden } = homepage(home);

  // Client-side navigation back to "/" must show the version this page load
  // already showed, which only the browser knows: in "ab" it gets both pages to
  // choose from. A full page load needs just the one, so nobody downloads the
  // other on arrival. Browsers that don't send the header get both.
  const fullLoad = (await headers()).get("sec-fetch-dest") === "document";
  const both = homepageMode() === "ab" && !fullLoad;
  const needs = (v: HomeVariant) => both || v === variant;

  return (
    <HomeVariantSwitch
      picked={variant}
      overridden={overridden}
      pages={{
        "3d": needs("3d") ? <HomePage3D /> : undefined,
        classic: needs("classic") ? <HomePage /> : undefined,
      }}
    />
  );
}
