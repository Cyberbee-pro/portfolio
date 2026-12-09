import { Suspense } from "react";
import {
  getPublicCertificates,
  getPublicProjects,
  getPublicSiteConfig,
  getPublicSkills,
  resolveProjectsMetadata,
} from "@/lib/about-core";
import { CertificatesSection } from "@/components/CertificatesSection";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { HeroRevealStage } from "@/components/HeroRevealStage";
import { ProjectsToCertificatesShutter } from "@/components/ProjectsToCertificatesShutter";
import { HeroBurinHatch } from "@/components/ui/hero-burin-hatch";

async function PortfolioEntry() {
  const [result, skills, projects, certificates] = await Promise.all([
    getPublicSiteConfig(),
    getPublicSkills(),
    getPublicProjects(),
    getPublicCertificates(),
  ]);

  if (!result.ok) {
    return <ConfigErrorScreen reason={result.reason} />;
  }

  const rawProjects =
    projects.length > 0 ? projects : (result.config.projects ?? []);
  const resolvedProjects = resolveProjectsMetadata(
    rawProjects,
    skills,
    result.config.name,
  );
  const resolvedCertificates =
    certificates.length > 0
      ? certificates
      : (result.config.certificates ?? []);

  return (
    <main className="relative w-full bg-[var(--bg-canvas)]">
      <HeroRevealStage
        siteConfig={result.config}
        skills={skills}
        projects={resolvedProjects}
      >
        <HeroBurinHatch config={result.config} />
      </HeroRevealStage>
      <ProjectsToCertificatesShutter>
        <CertificatesSection certificates={resolvedCertificates} />
      </ProjectsToCertificatesShutter>
    </main>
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
