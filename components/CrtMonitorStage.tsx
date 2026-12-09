"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  createGlyphSwellEngine,
  type GlyphSwellEngine,
} from "@/lib/glyph-swell-renderer";

const CRT_MODEL_PATH = "/assets/3d/crt_monitor.glb";
const CRT_SCREEN_LOGICAL_W = 300;
const CRT_SCREEN_LOGICAL_H = 330;

interface CrtMonitorStageProps {
  slotRef: RefObject<HTMLDivElement | null>;
  scrollProgressRef: RefObject<number>;
  registerScrollRenderer?: (renderFn: (() => void) | null) => void;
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

function buildCrtScreenOverlayGeometry(
  sourceGeometry: THREE.BufferGeometry
): THREE.BufferGeometry | null {
  const posAttr = sourceGeometry.getAttribute("position");
  const normAttr = sourceGeometry.getAttribute("normal");
  const uvAttr = sourceGeometry.getAttribute("uv");
  const indexAttr = sourceGeometry.getIndex();
  if (!posAttr || !normAttr || !uvAttr || !indexAttr) {
    return null;
  }

  // Isolate the 6x6 curved screen glass grid from Cube_Material_0 without disturbing bezel/stand
  const screenVertSet = new Set<number>();
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const nx = normAttr.getX(i);
    const u = uvAttr.getX(i);
    const v = uvAttr.getY(i);
    if (
      nx > 0.9 &&
      x > 0.18 &&
      x < 0.43 &&
      y > -0.8 &&
      y < 0.8 &&
      z > -0.72 &&
      z < 0.76 &&
      u > 0.77 &&
      v < 0.22
    ) {
      screenVertSet.add(i);
    }
  }

  if (screenVertSet.size === 0) {
    return null;
  }

  const triIndices: number[] = [];
  for (let i = 0; i < indexAttr.count; i += 3) {
    const a = indexAttr.getX(i);
    const b = indexAttr.getX(i + 1);
    const c = indexAttr.getX(i + 2);
    if (screenVertSet.has(a) && screenVertSet.has(b) && screenVertSet.has(c)) {
      triIndices.push(a, b, c);
    }
  }

  if (triIndices.length === 0) {
    return null;
  }

  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const vi of screenVertSet) {
    const y = posAttr.getY(vi);
    const z = posAttr.getZ(vi);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const spanY = Math.max(1e-4, maxY - minY);
  const spanZ = Math.max(1e-4, maxZ - minZ);

  const vertRemap = new Map<number, number>();
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const outIndices: number[] = [];

  for (const origIdx of triIndices) {
    let mappedIdx = vertRemap.get(origIdx);
    if (mappedIdx === undefined) {
      const nx = normAttr.getX(origIdx);
      const ny = normAttr.getY(origIdx);
      const nz = normAttr.getZ(origIdx);
      const x = posAttr.getX(origIdx) + nx * 0.004;
      const y = posAttr.getY(origIdx) + ny * 0.004;
      const z = posAttr.getZ(origIdx) + nz * 0.004;

      mappedIdx = positions.length / 3;
      vertRemap.set(origIdx, mappedIdx);
      positions.push(x, y, z);
      normals.push(nx, ny, nz);
      // After -PI/2 Y rotation: raw +Z is screen left, raw -Z is screen right;
      // with flipY=false, v=0 maps to canvas top (+Y) and v=1 to bottom (-Y).
      uvs.push((maxZ - z) / spanZ, (maxY - y) / spanY);
    }
    outIndices.push(mappedIdx);
  }

  const screenGeom = new THREE.BufferGeometry();
  screenGeom.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3)
  );
  screenGeom.setAttribute(
    "normal",
    new THREE.Float32BufferAttribute(normals, 3)
  );
  screenGeom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  screenGeom.setIndex(outIndices);
  return screenGeom;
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
 * Full-frame Three.js WebGL stage for public/assets/3d/crt_monitor.glb.
 * Projects into slotRef at scrollProgress=0, then rotates square-on and pans/dollies
 * directly into the CRT screen face as scrollProgress approaches 1.
 */
export function CrtMonitorStage({
  slotRef,
  scrollProgressRef,
  registerScrollRenderer,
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
  const registerScrollRendererRef = useRef(registerScrollRenderer);
  useEffect(() => {
    onProgressRef.current = onProgress;
    onReadyRef.current = onReady;
    onErrorRef.current = onError;
    registerScrollRendererRef.current = registerScrollRenderer;
  }, [onProgress, onReady, onError, registerScrollRenderer]);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) {
      return;
    }

    let disposed = false;
    let aliveFonts = true;
    let rafId: number | null = null;
    let loadedRoot: THREE.Object3D | null = null;
    let screenGeom: THREE.BufferGeometry | null = null;
    let screenMaterial: THREE.MeshStandardMaterial | null = null;
    let screenTexture: THREE.CanvasTexture | null = null;
    let glyphEngine: GlyphSwellEngine | null = null;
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
    const targetExtent = readCssNumber(styles, "--crt-model-extent", 2.1);
    const cameraZ = readCssNumber(styles, "--crt-camera-z", 3.5);
    const screenTargetYToken = readCssNumber(
      styles,
      "--crt-screen-center-y",
      0.14
    );
    const dollyEndZToken = readCssNumber(styles, "--crt-dolly-end-z", 1.55);
    const hoverRadiusFactor = readCssNumber(
      styles,
      "--crt-hover-radius-factor",
      0.55
    );
    const maxHoverTilt = readCssNumber(styles, "--crt-hover-max-tilt", 0.08);
    const screenEmissiveIntensity = readCssNumber(
      styles,
      "--crt-screen-emissive-intensity",
      0.9
    );
    const inkWhiteColor = readCssColor(styles, "--ink-primary");

    const screenCanvas = document.createElement("canvas");
    const glyphDpr = Math.min(window.devicePixelRatio || 1, 2);
    const coarsePointer = !window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;
    glyphEngine = createGlyphSwellEngine({
      canvas: screenCanvas,
      dpr: glyphDpr,
      coarse: coarsePointer,
      fillBackground: true,
    });
    if (glyphEngine) {
      glyphEngine.resize(CRT_SCREEN_LOGICAL_W, CRT_SCREEN_LOGICAL_H);
      screenTexture = new THREE.CanvasTexture(screenCanvas);
      screenTexture.flipY = false;
      screenTexture.colorSpace = THREE.SRGBColorSpace;
      screenTexture.minFilter = THREE.LinearFilter;
      screenTexture.magFilter = THREE.LinearFilter;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);

    const ambientLight = new THREE.AmbientLight(ambientColor, 0.95);
    const hemiLight = new THREE.HemisphereLight(keyColor, ambientColor, 0.75);
    const keyLight = new THREE.DirectionalLight(keyColor, 2.1);
    keyLight.position.set(-2.6, 3.4, 4.2);

    const fillLight = new THREE.DirectionalLight(fillColor, 0.85);
    fillLight.position.set(2.8, 1.2, 3.0);

    const pinkRimLight = new THREE.DirectionalLight(pinkRimColor, 1.75);
    pinkRimLight.position.set(3.4, 2.0, -2.8);

    scene.add(ambientLight, hemiLight, keyLight, fillLight, pinkRimLight);

    const monitorGroup = new THREE.Group();
    const hoverGroup = new THREE.Group();
    const modelAlignGroup = new THREE.Group();
    // Raw GLB front face points +X; rotate -90deg so front faces local +Z
    modelAlignGroup.rotation.y = -Math.PI / 2;
    hoverGroup.add(modelAlignGroup);
    monitorGroup.add(hoverGroup);

    const baseRotY = -0.28;
    const baseRotX = 0.06;
    // Monitor transform stays fixed in world space; only the camera moves on scroll
    monitorGroup.rotation.set(baseRotX, baseRotY, 0);
    scene.add(monitorGroup);

    const monitorQuat = new THREE.Quaternion().setFromEuler(
      monitorGroup.rotation
    );
    const glassNormal = new THREE.Vector3(0, 0, 1)
      .applyQuaternion(monitorQuat)
      .normalize();

    const startCamPos = new THREE.Vector3(0, 0, cameraZ);
    const startLookAt = new THREE.Vector3(0, 0, 0);
    const endLookAt = new THREE.Vector3();
    const endCamPos = new THREE.Vector3();
    const ctrlCamPos = new THREE.Vector3();
    const currentCamPos = new THREE.Vector3();
    const currentLookAt = new THREE.Vector3();

    let crtWorldX = 0;
    let crtWorldY = 0;
    let startCamZ = cameraZ;
    let screenTargetY = screenTargetYToken;
    let dollyEndZ = dollyEndZToken;

    const updateCameraTrajectory = () => {
      startCamPos.set(0, 0, startCamZ);
      endLookAt
        .set(0, screenTargetY, 0)
        .applyQuaternion(monitorQuat)
        .add(monitorGroup.position);
      endCamPos.copy(endLookAt).addScaledVector(glassNormal, dollyEndZ);

      // Smooth arc swinging horizontally toward the CRT normal axis before final push
      ctrlCamPos.set(
        THREE.MathUtils.lerp(startCamPos.x, endCamPos.x, 0.55),
        THREE.MathUtils.lerp(startCamPos.y, endCamPos.y, 0.35),
        THREE.MathUtils.lerp(startCamPos.z, endCamPos.z, 0.5)
      );
    };

    const syncSize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) {
        return;
      }

      const aspect = width / height;
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);

      const slotEl = slotRef.current;
      if (!slotEl) {
        crtWorldX = 0;
        crtWorldY = 0;
        startCamZ = aspect < 0.85 ? cameraZ / Math.max(aspect, 0.65) : cameraZ;
        monitorGroup.position.set(0, 0, 0);
        updateCameraTrajectory();
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const slotRect = slotEl.getBoundingClientRect();
      const scaleX = containerRect.width / width;
      const scaleY = containerRect.height / height;
      if (
        slotRect.width === 0 ||
        slotRect.height === 0 ||
        scaleX <= 0 ||
        scaleY <= 0
      ) {
        return;
      }

      // Normalize rects against ancestor CSS scale (e.g. initial hero scale(0.18))
      const slotW = slotRect.width / scaleX;
      const slotH = slotRect.height / scaleY;

      const slotAspect = slotW / slotH;
      const baseZ =
        slotAspect < 0.85 ? cameraZ / Math.max(slotAspect, 0.65) : cameraZ;
      const scaleH = height / slotH;
      startCamZ = baseZ * scaleH;

      const slotCenterX =
        (slotRect.left - containerRect.left) / scaleX + slotW * 0.5;
      const slotCenterY =
        (slotRect.top - containerRect.top) / scaleY + slotH * 0.5;

      const visibleWorldH =
        2 * startCamZ * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const worldPerPx = visibleWorldH / height;

      // Anchor CRT monitor in its resting right-side (or stacked mobile) world position
      crtWorldX = (slotCenterX - width * 0.5) * worldPerPx;
      crtWorldY = -(slotCenterY - height * 0.5) * worldPerPx;
      monitorGroup.position.set(crtWorldX, crtWorldY, 0);
      updateCameraTrajectory();
    };

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const finePointer = !coarsePointer;

    if (glyphEngine && screenTexture) {
      if (reducedMotion) {
        glyphEngine.renderStaticReduced();
      } else {
        glyphEngine.triggerDown(
          CRT_SCREEN_LOGICAL_W * 0.5,
          CRT_SCREEN_LOGICAL_H * 0.48
        );
        glyphEngine.frame(0);
      }
      screenTexture.needsUpdate = true;

      document.fonts?.ready.then(() => {
        if (!aliveFonts || disposed || !glyphEngine || !screenTexture) {
          return;
        }
        glyphEngine.repaintAtlas();
        if (reducedMotion) {
          glyphEngine.renderStaticReduced();
        } else {
          glyphEngine.stepLive(performance.now(), 0);
        }
        screenTexture.needsUpdate = true;
        if (isModelReady) {
          renderer.render(scene, camera);
        }
      });
    }

    let targetPointerX = 0;
    let targetPointerY = 0;
    let currentPointerX = 0;
    let currentPointerY = 0;

    const handlePointerMove = (event: PointerEvent) => {
      if (scrollProgressRef.current > 0.2) {
        targetPointerX = 0;
        targetPointerY = 0;
        return;
      }

      const hoverTarget = slotRef.current ?? container;
      const rect = hoverTarget.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        return;
      }

      const centerX = rect.left + rect.width * 0.5;
      const centerY = rect.top + rect.height * 0.5;
      const halfSize = Math.min(rect.width, rect.height) * 0.5;
      const radius = Math.max(1, halfSize * hoverRadiusFactor);

      const dx = event.clientX - centerX;
      const dy = event.clientY - centerY;
      const dist = Math.hypot(dx, dy);

      if (dist >= radius) {
        targetPointerX = 0;
        targetPointerY = 0;
        return;
      }

      // Linear tilt near center with C1 smoothstep falloff to 0 at the localized perimeter
      const falloff = THREE.MathUtils.smoothstep(1 - dist / radius, 0, 0.35);
      targetPointerX = (dx / radius) * falloff;
      targetPointerY = (dy / radius) * falloff;

      if (glyphEngine) {
        glyphEngine.triggerMove(
          ((dx / rect.width) + 0.5) * CRT_SCREEN_LOGICAL_W,
          ((dy / rect.height) + 0.5) * CRT_SCREEN_LOGICAL_H
        );
      }
    };

    const handlePointerLeave = () => {
      targetPointerX = 0;
      targetPointerY = 0;
    };

    if (finePointer && !reducedMotion) {
      window.addEventListener("pointermove", handlePointerMove, {
        passive: true,
      });
      document.addEventListener("pointerleave", handlePointerLeave, {
        passive: true,
      });
    }

    const screenStepInterval = coarsePointer ? 33 : 24;
    const transformEpsilon = 1e-4;
    let lastBroadcastRotX = 0;
    let lastBroadcastRotY = 0;
    let lastBroadcastVel = 0;
    let lastBroadcastScroll = 0;
    let lastBroadcastTime = 0;

    const applySceneFrame = () => {
      if (
        !reducedMotion &&
        isInView &&
        !document.hidden &&
        glyphEngine &&
        screenTexture &&
        glyphEngine.stepLive(performance.now(), screenStepInterval)
      ) {
        screenTexture.needsUpdate = true;
      }

      const p = reducedMotion
        ? 0
        : THREE.MathUtils.clamp(scrollProgressRef.current, 0, 1);

      const pointerWeight = 1 - THREE.MathUtils.clamp(p * 5, 0, 1);
      currentPointerX += (targetPointerX - currentPointerX) * 0.08;
      currentPointerY += (targetPointerY - currentPointerY) * 0.08;

      // Hover micro-tilt applies only around scroll=0 and damps cleanly to 0 on scroll;
      // monitorGroup itself stays frozen in world space.
      hoverGroup.rotation.y = currentPointerX * maxHoverTilt * pointerWeight;
      hoverGroup.rotation.x =
        currentPointerY * (maxHoverTilt * 0.56) * pointerWeight;

      // Interpolate only camera position (quadratic Bezier arc) and lookAt onto glass normal
      const tCam = THREE.MathUtils.smoothstep(p, 0, 0.92);
      const tLook = THREE.MathUtils.smoothstep(p, 0, 0.62);
      const invCam = 1 - tCam;

      currentCamPos.set(
        invCam * invCam * startCamPos.x +
          2 * invCam * tCam * ctrlCamPos.x +
          tCam * tCam * endCamPos.x,
        invCam * invCam * startCamPos.y +
          2 * invCam * tCam * ctrlCamPos.y +
          tCam * tCam * endCamPos.y,
        invCam * invCam * startCamPos.z +
          2 * invCam * tCam * ctrlCamPos.z +
          tCam * tCam * endCamPos.z
      );
      currentLookAt.lerpVectors(startLookAt, endLookAt, tLook);

      camera.position.copy(currentCamPos);
      camera.lookAt(currentLookAt);
      renderer.render(scene, camera);

      const maxPitchTilt = maxHoverTilt * 0.56;
      const normRotY =
        maxHoverTilt > 0
          ? THREE.MathUtils.clamp(hoverGroup.rotation.y / maxHoverTilt, -1, 1)
          : 0;
      const normRotX =
        maxPitchTilt > 0
          ? THREE.MathUtils.clamp(hoverGroup.rotation.x / maxPitchTilt, -1, 1)
          : 0;
      const now = performance.now();
      const dtSec =
        lastBroadcastTime > 0
          ? Math.max(1 / 240, (now - lastBroadcastTime) / 1000)
          : 1 / 60;
      const rawVel =
        Math.hypot(normRotX - lastBroadcastRotX, normRotY - lastBroadcastRotY) /
        dtSec;
      const velocity = reducedMotion
        ? 0
        : THREE.MathUtils.clamp(rawVel * 0.15, 0, 1);

      if (
        Math.abs(normRotX - lastBroadcastRotX) > transformEpsilon ||
        Math.abs(normRotY - lastBroadcastRotY) > transformEpsilon ||
        Math.abs(velocity - lastBroadcastVel) > transformEpsilon ||
        Math.abs(p - lastBroadcastScroll) > transformEpsilon
      ) {
        lastBroadcastRotX = normRotX;
        lastBroadcastRotY = normRotY;
        lastBroadcastVel = velocity;
        lastBroadcastScroll = p;
        window.dispatchEvent(
          new CustomEvent("crt:transform", {
            detail: {
              rotX: normRotX,
              rotY: normRotY,
              velocity,
              scroll: p,
            },
          })
        );
      }
      lastBroadcastTime = now;
    };

    registerScrollRendererRef.current?.(() => {
      if (!disposed && isModelReady) {
        applySceneFrame();
      }
    });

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

      applySceneFrame();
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
      if (isModelReady) {
        applySceneFrame();
      }
    });
    resizeObserver.observe(container);
    if (slotRef.current) {
      resizeObserver.observe(slotRef.current);
    }

    syncSize();

    let maxReportedPct = 0;
    let hasComputableBytes = false;
    let asymptoticIntervalId: number | null = null;
    const loadStartMs = performance.now();

    const reportProgress = (pct: number) => {
      if (disposed) return;
      const clamped = Math.min(100, Math.max(maxReportedPct, Math.round(pct)));
      if (clamped > maxReportedPct) {
        maxReportedPct = clamped;
        onProgressRef.current?.(clamped);
      }
    };

    const stopAsymptoticProgress = () => {
      if (asymptoticIntervalId !== null) {
        window.clearInterval(asymptoticIntervalId);
        asymptoticIntervalId = null;
      }
    };

    // Fallback asymptotic progress toward 90% when compressed/chunked HTTP omits Content-Length
    asymptoticIntervalId = window.setInterval(() => {
      if (disposed || isModelReady || hasComputableBytes) {
        stopAsymptoticProgress();
        return;
      }
      const elapsedMs = performance.now() - loadStartMs;
      const curvedPct = Math.round(90 * (1 - Math.exp(-elapsedMs / 1800)));
      reportProgress(Math.min(90, curvedPct));
    }, 50);

    const manager = new THREE.LoadingManager();
    manager.onProgress = (_url, itemsLoaded, itemsTotal) => {
      if (disposed || itemsTotal <= 0) {
        return;
      }
      const pct = Math.min(92, Math.round((itemsLoaded / itemsTotal) * 92));
      reportProgress(pct);
    };

    const loader = new GLTFLoader(manager);
    loader.load(
      CRT_MODEL_PATH,
      (gltf) => {
        if (disposed) {
          stopAsymptoticProgress();
          disposeObjectResources(gltf.scene);
          return;
        }
        stopAsymptoticProgress();
        reportProgress(94);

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

        modelAlignGroup.add(loadedRoot);

        // Attach live GlyphSwell CanvasTexture onto isolated CRT curved screen glass mesh
        if (screenTexture) {
          loadedRoot.traverse((child) => {
            if (
              !(child instanceof THREE.Mesh) ||
              screenMaterial !== null
            ) {
              return;
            }
            const builtGeom = buildCrtScreenOverlayGeometry(child.geometry);
            if (!builtGeom) {
              return;
            }
            screenGeom = builtGeom;
            screenMaterial = new THREE.MeshStandardMaterial({
              color: inkWhiteColor,
              map: screenTexture,
              emissive: inkWhiteColor,
              emissiveMap: screenTexture,
              emissiveIntensity: screenEmissiveIntensity,
              roughness: 0.28,
              metalness: 0.05,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            });
            const screenMesh = new THREE.Mesh(screenGeom, screenMaterial);
            screenMesh.name = "crt-screen-glyph-overlay";
            child.add(screenMesh);
          });
        }

        // Derive front-face glass target from normalized aligned Box3
        const alignedBox = new THREE.Box3().setFromObject(modelAlignGroup);
        const alignedSize = new THREE.Vector3();
        alignedBox.getSize(alignedSize);
        screenTargetY = Math.max(screenTargetYToken, alignedSize.y * 0.075);
        dollyEndZ = Math.max(dollyEndZToken, alignedBox.max.z + 0.55);

        syncSize();
        applySceneFrame();
        renderer.compile(scene, camera);
        applySceneFrame();

        isModelReady = true;
        setStatus("ready");
        reportProgress(100);
        onReadyRef.current?.();

        syncLoopState();
      },
      (xhr) => {
        if (disposed || !xhr.lengthComputable || xhr.total <= 0 || xhr.loaded <= 0) {
          return;
        }
        hasComputableBytes = true;
        stopAsymptoticProgress();
        const pct = Math.min(90, Math.round((xhr.loaded / xhr.total) * 90));
        reportProgress(pct);
      },
      () => {
        stopAsymptoticProgress();
        if (!disposed) {
          setStatus("error");
          reportProgress(100);
          onErrorRef.current?.();
        }
      }
    );

    return () => {
      disposed = true;
      aliveFonts = false;
      stopAsymptoticProgress();
      registerScrollRendererRef.current?.(null);
      stopLoop();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      intersectionObserver.disconnect();
      resizeObserver.disconnect();
      if (finePointer && !reducedMotion) {
        window.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("pointerleave", handlePointerLeave);
      }
      if (loadedRoot) {
        disposeObjectResources(loadedRoot);
      }
      screenGeom?.dispose();
      screenMaterial?.dispose();
      screenTexture?.dispose();
      glyphEngine?.dispose();
      renderer.dispose();
    };
  }, [slotRef, scrollProgressRef]);

  return (
    <div
      ref={containerRef}
      data-crt-stage
      className="crt-stage-overlay pointer-events-none"
    >
      <canvas
        ref={canvasRef}
        aria-label="3D CRT monitor model"
        className="block h-full w-full"
      />
      {status === "error" && (
        <div className="absolute inset-0 flex items-center justify-center border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-center text-sm text-[var(--ink-muted)]">
          CRT display unavailable
        </div>
      )}
    </div>
  );
}
