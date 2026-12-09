import { Suspense } from "react";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { AllProjectsView } from "@/components/AllProjectsView";
import { RouteProgressLoader } from "@/components/ui/RouteProgressLoader";
import {
  getPublicProjects,
  getPublicSiteConfig,
  getPublicSkills,
  resolveProjectsMetadata,
} from "@/lib/about-core";

async function AllProjectsEntry() {
  const [configResult, skills, projects] = await Promise.all([
    getPublicSiteConfig(),
    getPublicSkills(),
    getPublicProjects(),
  ]);

  if (!configResult.ok) {
    return <ConfigErrorScreen reason={configResult.reason} />;
  }

  const rawProjects =
    projects.length > 0 ? projects : (configResult.config.projects ?? []);
  const resolvedProjects = resolveProjectsMetadata(
    rawProjects,
    skills,
    configResult.config.name,
  );

  return <AllProjectsView projects={resolvedProjects} />;
}

export default function AllProjectsPage() {
  return (
    <Suspense fallback={<RouteProgressLoader label="Loading all projects" />}>
      <AllProjectsEntry />
    </Suspense>
  );
}
