import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { ProjectDetailView } from "@/components/ProjectDetailView";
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
  return (
    <main
      aria-busy="true"
      className="flex min-h-dvh w-full items-center justify-center bg-[var(--bg-canvas)] font-mono text-xs text-[var(--text-muted)]"
    >
      Loading project...
    </main>
  );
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
