"use client";

import { useEffect } from "react";

/**
 * Registers the 30-day static/media Service Worker in production only
 * so local dev / HMR stays untouched. Fails open silently if unsupported.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .catch(() => {
        // Fail open silently when SW registration is blocked
      });
  }, []);

  return null;
}

export default ServiceWorkerRegister;
