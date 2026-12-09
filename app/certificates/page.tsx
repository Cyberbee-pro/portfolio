import { Suspense } from "react";
import { AllCertificatesView } from "@/components/AllCertificatesView";
import { ConfigErrorScreen } from "@/components/ConfigErrorScreen";
import { RouteProgressLoader } from "@/components/ui/RouteProgressLoader";
import {
  getPublicCertificates,
  getPublicSiteConfig,
} from "@/lib/about-core";

async function AllCertificatesEntry() {
  const [configResult, certificates] = await Promise.all([
    getPublicSiteConfig(),
    getPublicCertificates(),
  ]);

  if (!configResult.ok) {
    return <ConfigErrorScreen reason={configResult.reason} />;
  }

  const resolvedCertificates =
    certificates.length > 0
      ? certificates
      : (configResult.config.certificates ?? []);

  return <AllCertificatesView certificates={resolvedCertificates} />;
}

export default function AllCertificatesPage() {
  return (
    <Suspense fallback={<RouteProgressLoader label="Loading all certificates" />}>
      <AllCertificatesEntry />
    </Suspense>
  );
}
