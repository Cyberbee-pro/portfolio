import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { ProjectDetailView } from "@/components/ProjectDetailView";
import { RouteProgressLoader } from "@/components/ui/RouteProgressLoader";
import { getPublicProjectBySlug } from "@/lib/about-core";

async function ProjectDetailEntry({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const result = await getPublicProjectBySlug(slug);

  if (!result.ok) {
    if (result.reason === "not_found") {
      notFound();
    }
    return <ConfigErrorScreen reason={result.reason} />;
  }

  return <ProjectDetailView project={result.project} />;
}

function ProjectDetailFallback() {
  return <RouteProgressLoader label="Loading project" />;
}

export default function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <Suspense fallback={<ProjectDetailFallback />}>
      <ProjectDetailEntry params={params} />
    </Suspense>
  );
}
