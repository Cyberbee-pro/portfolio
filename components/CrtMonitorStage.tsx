"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const CRT_MODEL_PATH = "/assets/3d/crt_monitor.glb";

interface CrtMonitorStageProps {
  onProgress?: (percent: number) => void;
  onReady?: () => void;
  onError?: () => void;
}

function readCssColor(styles: CSSStyleDeclaration, token: string): THREE.Color {
  const value = styles.getPropertyValue(token).trim();
  return new THREE.Color(value || undefined);
}

function readCssNumber(
  styles: CSSStyleDeclaration,
  token: string,
  fallback: number
): number {
  const parsed = Number.parseFloat(styles.getPropertyValue(token).trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function disposeObjectResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) {
      return;
    }

    obj.geometry?.dispose();

    const materials = Array.isArray(obj.material)
      ? obj.material
      : [obj.material];

    for (const mat of materials) {
      if (!mat) {
        continue;
      }
      for (const value of Object.values(mat)) {
        if (value instanceof THREE.Texture) {
          value.dispose();
        }
      }
      mat.dispose();
    }
  });
}

/**
 * Three.js WebGL stage for public/assets/3d/crt_monitor.glb with capped DPR,
 * shader pre-compilation, visibility/offscreen rAF pausing, and full cleanup.
 */
export function CrtMonitorStage({
  onProgress,
  onReady,
  onError,
}: CrtMonitorStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");

  const onProgressRef = useRef(onProgress);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onProgressRef.current = onProgress;
    onReadyRef.current = onReady;
    onErrorRef.current = onError;
  }, [onProgress, onReady, onError]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    let disposed = false;
    let rafId: number | null = null;
    let loadedRoot: THREE.Object3D | null = null;
    let isInView = true;
    let isModelReady = false;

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
          setStatus("error");
          onProgressRef.current?.(100);
          onErrorRef.current?.();
        }
      });
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const styles = getComputedStyle(document.documentElement);
    const keyColor = readCssColor(styles, "--crt-key-light");
    const fillColor = readCssColor(styles, "--crt-fill-light");
    const ambientColor = readCssColor(styles, "--crt-ambient-light");
    const pinkRimColor = readCssColor(styles, "--accent-pink");
    const targetExtent = readCssNumber(styles, "--crt-model-extent", 2.3);
    const cameraZ = readCssNumber(styles, "--crt-camera-z", 5.05);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
    camera.position.set(0, 0.0, cameraZ);
    camera.lookAt(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(ambientColor, 0.95);
    const hemiLight = new THREE.HemisphereLight(keyColor, ambientColor, 0.75);
    const keyLight = new THREE.DirectionalLight(keyColor, 2.1);
    keyLight.position.set(-2.6, 3.4, 4.2);

    const fillLight = new THREE.DirectionalLight(fillColor, 0.85);
    fillLight.position.set(2.8, 1.2, 3.0);

    const pinkRimLight = new THREE.DirectionalLight(pinkRimColor, 1.75);
    pinkRimLight.position.set(3.4, 2.0, -2.8);

    scene.add(ambientLight, hemiLight, keyLight, fillLight, pinkRimLight);

    const pivot = new THREE.Group();
    const baseRotY = -Math.PI / 2 - 0.28;
    const baseRotX = 0.06;
    pivot.rotation.set(baseRotX, baseRotY, 0);
    scene.add(pivot);

    const syncSize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) {
        return;
      }
      const aspect = width / height;
      camera.aspect = aspect;
      // Scale distance in narrow portrait viewports so horizontal FOV never clips the CRT
      camera.position.z =
        aspect < 0.85 ? cameraZ / Math.max(aspect, 0.65) : cameraZ;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    syncSize();

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const finePointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;

    let targetPointerX = 0;
    let targetPointerY = 0;
    let currentPointerX = 0;
    let currentPointerY = 0;

    const handlePointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      targetPointerX = THREE.MathUtils.clamp(nx, -1, 1);
      targetPointerY = THREE.MathUtils.clamp(ny, -1, 1);
    };

    const handlePointerLeave = () => {
      targetPointerX = 0;
      targetPointerY = 0;
    };

    if (finePointer && !reducedMotion) {
      container.addEventListener("pointermove", handlePointerMove, {
        passive: true,
      });
      container.addEventListener("pointerleave", handlePointerLeave, {
        passive: true,
      });
    }

    const startTime = performance.now();

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = () => {
      if (disposed || document.hidden || !isInView || !isModelReady) {
        rafId = null;
        return;
      }

      const elapsed = (performance.now() - startTime) * 0.001;
      currentPointerX += (targetPointerX - currentPointerX) * 0.07;
      currentPointerY += (targetPointerY - currentPointerY) * 0.07;

      const idleSway = Math.sin(elapsed * 0.65) * 0.035;
      pivot.rotation.y = baseRotY + currentPointerX * 0.18 + idleSway;
      pivot.rotation.x = baseRotX + currentPointerY * 0.1;

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(tick);
    };

    const syncLoopState = () => {
      if (disposed || !isModelReady) {
        return;
      }
      if (reducedMotion || document.hidden || !isInView) {
        stopLoop();
        return;
      }
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handleVisibilityChange = () => {
      syncLoopState();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        isInView = entries.some((entry) => entry.isIntersecting);
        syncLoopState();
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    const resizeObserver = new ResizeObserver(() => {
      syncSize();
      if (isModelReady && (reducedMotion || document.hidden || !isInView)) {
        renderer.render(scene, camera);
      }
    });
    resizeObserver.observe(container);

    const manager = new THREE.LoadingManager();
    manager.onProgress = (_url, itemsLoaded, itemsTotal) => {
      if (disposed || itemsTotal <= 0) {
        return;
      }
      const pct = Math.min(95, Math.round((itemsLoaded / itemsTotal) * 95));
      onProgressRef.current?.(pct);
    };

    const loader = new GLTFLoader(manager);
    loader.load(
      CRT_MODEL_PATH,
      (gltf) => {
        if (disposed) {
          disposeObjectResources(gltf.scene);
          return;
        }

        loadedRoot = gltf.scene;
        const box = new THREE.Box3().setFromObject(loadedRoot);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);

        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = targetExtent / maxDim;

        loadedRoot.scale.setScalar(scale);
        loadedRoot.position.set(
          -center.x * scale,
          -center.y * scale,
          -center.z * scale
        );

        pivot.add(loadedRoot);
        syncSize();
        renderer.compile(scene, camera);
        renderer.render(scene, camera);

        isModelReady = true;
        setStatus("ready");
        onProgressRef.current?.(100);
        onReadyRef.current?.();

        syncLoopState();
      },
      (xhr) => {
        if (disposed || !xhr.lengthComputable || xhr.total <= 0) {
          return;
        }
        const pct = Math.min(95, Math.round((xhr.loaded / xhr.total) * 95));
        onProgressRef.current?.(pct);
      },
      () => {
        if (!disposed) {
          setStatus("error");
          onProgressRef.current?.(100);
          onErrorRef.current?.();
        }
      }
    );

    return () => {
      disposed = true;
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      if (finePointer && !reducedMotion) {
        container.removeEventListener("pointermove", handlePointerMove);
        container.removeEventListener("pointerleave", handlePointerLeave);
      }
      if (loadedRoot) {
        disposeObjectResources(loadedRoot);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      data-crt-stage
      className="relative flex min-h-[var(--crt-min-height-mobile)] w-full items-center justify-center lg:min-h-[var(--crt-min-height-desktop)]"
    >
      <canvas
        ref={canvasRef}
        aria-label="3D CRT monitor model"
        className="block h-full min-h-[var(--crt-min-height-mobile)] w-full lg:min-h-[var(--crt-min-height-desktop)]"
      />
      {status === "error" && (
        <div className="absolute inset-0 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--ink-muted)]">
          CRT display unavailable
        </div>
      )}
    </div>
  );
}
