import { getPublicSiteConfig } from "@/lib/about-core";
import { HeroRevealStage } from "@/components/HeroRevealStage";

export default async function Home() {
  const siteConfig = await getPublicSiteConfig();

  return <HeroRevealStage siteConfig={siteConfig} />;
}
