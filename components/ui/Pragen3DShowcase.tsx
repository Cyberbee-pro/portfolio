"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Project3DAsset, Project3DHotspot } from "@/lib/about-core";
import { cn } from "@/lib/utils";

export interface Pragen3DShowcaseProps {
  asset: Project3DAsset;
  projectTitle: string;
  className?: string;
}

interface ProjectedHotspot {
  hotspot: Project3DHotspot;
  x: number;
  y: number;
  visible: boolean;
}

/**
 * Self-contained `pragen-3d-showcase` interactive 3D / 360-degree viewer module.
 * Supports `.glb` Three.js WebGL orbital rotation (with damped momentum, wireframe/studio toggle,
 * technical grid backdrop, optional numbered `[+]` hotspots, and keyboard rotation) as well as
 * image-sequence turntables when `asset.frames` is provided.
 */
export function Pragen3DShowcase({
  asset,
  projectTitle,
  className,
}: Pragen3DShowcaseProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [wireframe, setWireframe] = useState(false);
  const [nightMode, setNightMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeHotspotIdx, setActiveHotspotIdx] = useState<number | null>(null);
  const [frameIndex, setFrameIndex] = useState(0);
  const [projectedHotspots, setProjectedHotspots] = useState<
    ProjectedHotspot[]
  >([]);

  const controlsRef = useRef<{
    reset: () => void;
    nudge: (dyaw: number, dpitch: number) => void;
  } | null>(null);

  const hasGlb = Boolean(asset.url);
  const hasFrames = !hasGlb && asset.frames.length > 0;
  const wireframeRef = useRef(wireframe);

  // WebGL GLTF 3D viewer mode (Option B from pragen-3d-showcase)
  useEffect(() => {
    if (!hasGlb || !asset.url) return;
    const container = stageRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => {
        if (!disposed) {
          setLoading(false);
          setLoadError(true);
        }
      });
      return;
    }

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const styles = getComputedStyle(document.documentElement);
    const readColor = (token: string, fallbackToken?: string) => {
      const val =
        styles.getPropertyValue(token).trim() ||
        (fallbackToken ? styles.getPropertyValue(fallbackToken).trim() : "");
      return new THREE.Color(val || undefined);
    };

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 100);
    camera.position.set(0, 0.35, 3.6);

    const keyLight = new THREE.DirectionalLight(
      readColor("--crt-key-light", "--ink-primary"),
      2.2,
    );
    keyLight.position.set(2.8, 3.4, 3.8);
    const fillLight = new THREE.DirectionalLight(
      readColor("--crt-fill-light", "--ink-secondary"),
      0.9,
    );
    fillLight.position.set(-2.4, 1.0, 2.8);
    const rimLight = new THREE.DirectionalLight(
      readColor("--accent-pink"),
      1.6,
    );
    rimLight.position.set(-2.5, 1.8, -3.0);
    const ambient = new THREE.AmbientLight(
      readColor("--crt-ambient-light", "--bg-surface"),
      1.0,
    );
    scene.add(ambient, keyLight, fillLight, rimLight);

    const pivot = new THREE.Group();
    scene.add(pivot);

    let rootObj: THREE.Object3D | null = null;
    const materialsList: THREE.MeshStandardMaterial[] = [];
    const hotspotAnchors = asset.hotspots.map((hotspot, i) => {
      if (
        typeof hotspot.x === "number" &&
        typeof hotspot.y === "number" &&
        typeof hotspot.z === "number"
      ) {
        return new THREE.Vector3(hotspot.x, hotspot.y, hotspot.z);
      }
      const angle = (i / Math.max(1, asset.hotspots.length)) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(angle) * 0.7, 0.15, Math.sin(angle) * 0.7);
    });

    const syncSize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    syncSize();

    let yaw = -0.35;
    let pitch = 0.2;
    let targetYaw = yaw;
    let targetPitch = pitch;
    let velYaw = 0;
    let velPitch = 0;
    let isDragging = false;
    let dragPointerId = -1;
    let lastX = 0;
    let lastY = 0;
    let isInView = true;
    let rafId: number | null = null;
    let needsRender = true;
    const tempVec = new THREE.Vector3();

    const clampPitch = (p: number) => Math.max(-0.85, Math.min(0.95, p));

    const projectHotspots = () => {
      if (asset.hotspots.length === 0) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w === 0 || h === 0) return;
      const out: ProjectedHotspot[] = asset.hotspots.map((hotspot, idx) => {
        tempVec.copy(hotspotAnchors[idx]).applyEuler(pivot.rotation);
        const worldZ = tempVec.z;
        tempVec.project(camera);
        return {
          hotspot,
          x: (tempVec.x * 0.5 + 0.5) * w,
          y: (-tempVec.y * 0.5 + 0.5) * h,
          visible: worldZ > -0.15,
        };
      });
      setProjectedHotspots(out);
    };

    const drawFrame = () => {
      for (const mat of materialsList) {
        if (mat.wireframe !== wireframeRef.current) {
          mat.wireframe = wireframeRef.current;
          mat.needsUpdate = true;
        }
      }
      pivot.rotation.y = yaw;
      pivot.rotation.x = pitch;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      projectHotspots();
    };

    const tick = () => {
      if (disposed || document.hidden || !isInView) {
        rafId = null;
        return;
      }

      if (!isDragging && !reduced) {
        targetYaw += velYaw;
        targetPitch = clampPitch(targetPitch + velPitch);
        velYaw *= 0.92;
        velPitch *= 0.92;
        if (Math.abs(velYaw) < 1e-4) velYaw = 0;
        if (Math.abs(velPitch) < 1e-4) velPitch = 0;
      }

      const dYaw = targetYaw - yaw;
      const dPitch = targetPitch - pitch;
      if (reduced) {
        yaw = targetYaw;
        pitch = targetPitch;
      } else {
        yaw += dYaw * 0.16;
        pitch += dPitch * 0.16;
      }

      if (
        needsRender ||
        Math.abs(dYaw) > 1e-4 ||
        Math.abs(dPitch) > 1e-4 ||
        Math.abs(velYaw) > 1e-4 ||
        Math.abs(velPitch) > 1e-4
      ) {
        needsRender = false;
        drawFrame();
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const wake = () => {
      needsRender = true;
      if (!disposed && !document.hidden && isInView && rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    controlsRef.current = {
      reset: () => {
        targetYaw = -0.35;
        targetPitch = 0.2;
        velYaw = 0;
        velPitch = 0;
        wake();
      },
      nudge: (dyaw: number, dpitch: number) => {
        targetYaw += dyaw;
        targetPitch = clampPitch(targetPitch + dpitch);
        wake();
      },
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDragging = true;
      dragPointerId = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      velYaw = 0;
      velPitch = 0;
      canvas.setPointerCapture(e.pointerId);
      wake();
    };
    const onMove = (e: PointerEvent) => {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      velYaw = dx * 0.008;
      velPitch = dy * 0.006;
      targetYaw += velYaw;
      targetPitch = clampPitch(targetPitch + velPitch);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!isDragging || e.pointerId !== dragPointerId) return;
      isDragging = false;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      wake();
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);

    const ro = new ResizeObserver(() => {
      syncSize();
      wake();
    });
    ro.observe(container);

    const io = new IntersectionObserver(
      ([entry]) => {
        isInView = entry.isIntersecting;
        if (isInView) wake();
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    const onVisibility = () => {
      if (!document.hidden) wake();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const loader = new GLTFLoader();
    loader.load(
      asset.url,
      (gltf) => {
        if (disposed) return;
        rootObj = gltf.scene;
        const box = new THREE.Box3().setFromObject(rootObj);
        const sizeVec = new THREE.Vector3();
        const centerVec = new THREE.Vector3();
        box.getSize(sizeVec);
        box.getCenter(centerVec);

        const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z) || 1;
        const scale = 1.9 / maxDim;
        rootObj.scale.setScalar(scale);
        rootObj.position.set(
          -centerVec.x * scale,
          -centerVec.y * scale,
          -centerVec.z * scale,
        );

        rootObj.traverse((child) => {
          if (!(child instanceof THREE.Mesh)) return;
          const mats = Array.isArray(child.material)
            ? child.material
            : [child.material];
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              materialsList.push(mat);
            }
          }
        });

        pivot.add(rootObj);
        setLoading(false);
        setLoadError(false);
        drawFrame();
        wake();
      },
      undefined,
      () => {
        if (!disposed) {
          setLoading(false);
          setLoadError(true);
        }
      },
    );

    return () => {
      disposed = true;
      controlsRef.current = null;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      if (rootObj) {
        rootObj.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.geometry?.dispose();
          }
        });
      }
      materialsList.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [asset.url, asset.hotspots, hasGlb]);

  // Sync wireframe ref and trigger redraw when wireframe toggles
  useEffect(() => {
    wireframeRef.current = wireframe;
    controlsRef.current?.nudge(0, 0);
  }, [wireframe]);

  // Image-sequence turntable controls when `asset.frames` is used
  useEffect(() => {
    if (!hasFrames) return;
    queueMicrotask(() => setLoading(false));
    controlsRef.current = {
      reset: () => setFrameIndex(0),
      nudge: (dyaw: number) => {
        const delta = dyaw > 0 ? 1 : -1;
        setFrameIndex(
          (prev) =>
            (prev + delta + asset.frames.length) % asset.frames.length,
        );
      },
    };
    return () => {
      controlsRef.current = null;
    };
  }, [hasFrames, asset.frames.length]);

  const handleStageKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      controlsRef.current?.nudge(0.24, 0);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      controlsRef.current?.nudge(-0.24, 0);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      controlsRef.current?.nudge(0, -0.14);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      controlsRef.current?.nudge(0, 0.14);
    } else if (event.key === "r" || event.key === "R") {
      controlsRef.current?.reset();
    } else if (event.key === "Escape") {
      setActiveHotspotIdx(null);
    }
  };

  const handleFramePointerDown = (
    event: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!hasFrames || asset.frames.length <= 1) return;
    const startX = event.clientX;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    let lastPos = startX;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - lastPos;
      if (Math.abs(dx) >= 10) {
        const step = dx > 0 ? 1 : -1;
        setFrameIndex(
          (prev) => (prev + step + asset.frames.length) % asset.frames.length,
        );
        lastPos = ev.clientX;
      }
    };
    const onUp = (ev: PointerEvent) => {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      if (target.hasPointerCapture(ev.pointerId)) {
        target.releasePointerCapture(ev.pointerId);
      }
    };
    target.addEventListener("pointermove", onMove);
    target.addEventListener("pointerup", onUp);
  };

  const activeHotspot =
    activeHotspotIdx !== null ? asset.hotspots[activeHotspotIdx] : null;

  return (
    <section
      data-pragen-showcase
      aria-label={`${projectTitle} interactive 3D showcase`}
      className={cn(
        "relative w-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono text-xs text-[var(--text-muted)]">
          <span
            aria-hidden="true"
            className="inline-block size-2 bg-[var(--accent-pink)]"
          />
          <span>360 view</span>
          <span aria-hidden="true">·</span>
          <span>Drag or Arrow keys to rotate</span>
        </div>

        <div className="flex items-center gap-2">
          {hasGlb && (
            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              aria-pressed={wireframe}
              className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-pink)] hover:text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
            >
              {wireframe ? "Solid" : "Wireframe"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setNightMode((n) => !n)}
            aria-pressed={nightMode}
            className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-pink)] hover:text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
          >
            {nightMode ? "Studio" : "Night"}
          </button>
          <button
            type="button"
            onClick={() => controlsRef.current?.reset()}
            className="border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-pink)] hover:text-[var(--ink-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
          >
            Reset
          </button>
        </div>
      </div>

      <div
        ref={stageRef}
        tabIndex={0}
        onKeyDown={handleStageKeyDown}
        onPointerDown={hasFrames ? handleFramePointerDown : undefined}
        data-night={nightMode ? "true" : "false"}
        aria-label={`Interactive 3D viewer for ${projectTitle}. Press Arrow keys to rotate, R to reset.`}
        className="pragen-stage-frame pragen-technical-backdrop relative flex w-full cursor-grab items-center justify-center overflow-hidden active:cursor-grabbing focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
      >
        {hasGlb && (
          <canvas
            ref={canvasRef}
            className="absolute inset-0 h-full w-full touch-none"
          />
        )}

        {hasFrames && asset.frames[frameIndex] && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={asset.frames[frameIndex]}
            alt={`${projectTitle} 360 frame ${frameIndex + 1}`}
            className="pointer-events-none h-full max-h-[26rem] w-full object-contain select-none"
          />
        )}

        {loading && !loadError && (
          <div className="relative z-10 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-muted)]">
            Loading 3D object...
          </div>
        )}

        {loadError && (
          <div className="relative z-10 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-muted)]">
            Unable to initialize 3D asset in browser.
          </div>
        )}

        {hasGlb &&
          projectedHotspots.map((item, idx) =>
            item.visible ? (
              <button
                key={item.hotspot.id}
                type="button"
                aria-label={`Inspect ${item.hotspot.label}`}
                aria-expanded={activeHotspotIdx === idx}
                onClick={() =>
                  setActiveHotspotIdx((prev) => (prev === idx ? null : idx))
                }
                style={{
                  transform: `translate3d(${item.x}px, ${item.y}px, 0) translate(-50%, -50%)`,
                }}
                className="absolute top-0 left-0 z-20 border border-[var(--accent-pink)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-primary)] transition-colors hover:bg-[var(--accent-pink)] hover:text-[var(--bg-canvas)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-pink)]"
              >
                {activeHotspotIdx === idx ? `[-]` : `[+${idx + 1}]`}
              </button>
            ) : null,
          )}

        {activeHotspot && (
          <div
            role="region"
            aria-label={activeHotspot.label}
            className="absolute right-4 bottom-4 z-30 max-w-xs border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium text-[var(--accent-pink)]">
                {activeHotspot.label}
              </span>
              <button
                type="button"
                aria-label="Close hotspot details"
                onClick={() => setActiveHotspotIdx(null)}
                className="text-[var(--text-muted)] hover:text-[var(--ink-primary)]"
              >
                [-]
              </button>
            </div>
            {activeHotspot.spec && (
              <p className="mt-1.5 leading-relaxed text-[var(--ink-secondary)]">
                {activeHotspot.spec}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default Pragen3DShowcase;
