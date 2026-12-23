import type { Metadata } from "next";
import HomePage from "@/components/HomePage";
import HomePage3D from "@/components/home3d/HomePage3D";
import { homepageMode } from "@/lib/flags";
import { coverageName, pageMetadata } from "@/lib/seo";

// A function rather than a constant so the coverage follows US_ENABLED
export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({
    path: "/",
    title: "Liveability — Find where to live",
    description: `Address-level scores for air quality, walkability, transit, safety, schools, natural hazards and monthly costs, from official public data. Currently available for ${coverageName()}.`,
  });
}

// HOMEPAGE_3D picks the page; ?home=3d and ?home=classic preview either one.
// The canonical stays "/" in every case (generateMetadata above).
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { home } = await searchParams;
  return homepageMode(home) === "3d" ? <HomePage3D /> : <HomePage />;
}
