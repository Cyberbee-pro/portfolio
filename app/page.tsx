import { Suspense } from "react";
import {
  getPublicProjects,
  getPublicSiteConfig,
  getPublicSkills,
} from "@/lib/about-core";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { HeroRevealStage } from "@/components/HeroRevealStage";
import { HeroBurinHatch } from "@/components/ui/hero-burin-hatch";

async function PortfolioEntry() {
  const [result, skills, projects] = await Promise.all([
    getPublicSiteConfig(),
    getPublicSkills(),
    getPublicProjects(),
  ]);

  if (!result.ok) {
    return <ConfigErrorScreen reason={result.reason} />;
  }

  const resolvedProjects =
    projects.length > 0 ? projects : (result.config.projects ?? []);

  return (
    <HeroRevealStage
      siteConfig={result.config}
      skills={skills}
      projects={resolvedProjects}
    >
      <HeroBurinHatch config={result.config} />
    </HeroRevealStage>
  );
}

function EntryShellFallback() {
  return (
    <main
      aria-busy="true"
      className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)]"
    />
  );
}

export default function Home() {
  return (
    <Suspense fallback={<EntryShellFallback />}>
      <PortfolioEntry />
    </Suspense>
  );
}
