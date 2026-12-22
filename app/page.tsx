import { Suspense } from "react";
import {
  getPublicCertificates,
  getPublicProjects,
  getPublicSiteConfig,
  getPublicSkills,
  getPublicTruthSourceOrigin,
  resolveProjectsMetadata,
} from "@/lib/about-core";
import { CertificatesSection } from "@/components/CertificatesSection";
import { CertificatesToConnectShutter } from "@/components/CertificatesToConnectShutter";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { ConnectFooterSection } from "@/components/ConnectFooterSection";
import { HeroRevealStage } from "@/components/HeroRevealStage";
import { HybridScrollController } from "@/components/HybridScrollController";
import { ProjectsToCertificatesShutter } from "@/components/ProjectsToCertificatesShutter";
import { StageDwellBar } from "@/components/ui/StageDwellBar";
import { StageSoftKeysDock } from "@/components/ui/StageSoftKeysDock";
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
  const truthSourceOrigin = getPublicTruthSourceOrigin();
  const copyrightYear = new Date().getFullYear();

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
      <CertificatesToConnectShutter>
        <ConnectFooterSection
          socials={result.config.socials}
          resume={result.config.resume}
          truthSourceOrigin={truthSourceOrigin}
          copyrightYear={copyrightYear}
        />
      </CertificatesToConnectShutter>
      <HybridScrollController />
      <StageSoftKeysDock />
      <StageDwellBar />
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
