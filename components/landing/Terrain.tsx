"use client";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/*
 * Hero visual: a night terrain drawn as green points, with brighter points (posts)
 * drifting in from every direction and converging on one spot (the story).
 * three.js is loaded after first paint; the headline never waits for it.
 */

const HEIGHT_GLSL = /* glsl */ `
  float h(vec2 p, float t) {
    float v = 0.0;
    v += sin(p.x * 0.09 + t * 0.20) * 1.6;
    v += sin(p.y * 0.13 - t * 0.15 + p.x * 0.05) * 1.3;
    v += sin((p.x + p.y) * 0.21 + t * 0.32) * 0.55;
    v += sin(p.x * 0.37 - p.y * 0.29 + t * 0.45) * 0.28;
    // A rise under the focal point, so the story sits on a hill of its own posts.
    float d = length(p - vec2(0.0, -6.0));
    v += 4.6 * exp(-d * d / 140.0);
    return v;
  }
`;

const TERRAIN_VS = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  varying float vHeight;
  varying float vFade;
  ${HEIGHT_GLSL}
  void main() {
    vec3 p = position;
    p.y = h(p.xz, uTime);
    vHeight = p.y;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = -mv.z;
    vFade = smoothstep(95.0, 30.0, dist) * smoothstep(0.0, 14.0, dist);
    gl_PointSize = uPixel * (1.0 + 0.55 * smoothstep(0.0, 4.0, p.y)) * (42.0 / dist);
    gl_Position = projectionMatrix * mv;
  }
`;

const TERRAIN_FS = /* glsl */ `
  varying float vHeight;
  varying float vFade;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    float k = smoothstep(-2.5, 4.5, vHeight);
    vec3 low = vec3(0.04, 0.20, 0.08);
    vec3 high = vec3(0.71, 1.0, 0.22);
    vec3 col = mix(low, high, k * k);
    gl_FragColor = vec4(col, (0.25 + 0.75 * k) * vFade);
  }
`;

const FLOW_VS = /* glsl */ `
  uniform float uTime;
  uniform float uPixel;
  attribute float aSeed;
  varying float vAlpha;
  ${HEIGHT_GLSL}
  void main() {
    float phase = fract(uTime * 0.045 + aSeed * 7.31);
    float ang = aSeed * 6.2831 * 13.0;
    float r0 = 34.0 + fract(aSeed * 91.7) * 26.0;
    vec2 start = vec2(cos(ang), sin(ang) * 0.75) * r0 + vec2(0.0, -6.0);
    vec2 focus = vec2(0.0, -6.0);
    float e = phase * phase * (3.0 - 2.0 * phase);
    vec2 xz = mix(start, focus, e);
    vec3 p = vec3(xz.x, h(xz, uTime) + 0.7, xz.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = -mv.z;
    vAlpha = smoothstep(0.0, 0.12, phase) * (1.0 - smoothstep(0.86, 1.0, phase)) * smoothstep(100.0, 30.0, dist);
    gl_PointSize = uPixel * 2.4 * (42.0 / dist);
    gl_Position = projectionMatrix * mv;
  }
`;

const FLOW_FS = /* glsl */ `
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c);
    if (d > 0.25) discard;
    float core = smoothstep(0.25, 0.0, d);
    gl_FragColor = vec4(vec3(0.85, 1.0, 0.55), vAlpha * core);
  }
`;

export function Terrain({ className }: { className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let disposed = false;
    let cleanup = () => {};

    const start = async () => {
      const THREE = await import("three");
      if (disposed) return;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let renderer: InstanceType<typeof THREE.WebGLRenderer>;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "high-performance" });
      } catch {
        return; // No WebGL: the CSS glow behind the canvas stays as the visual.
      }
      const dpr = 1; // a pixel-art terrain gains nothing from more; this keeps the GPU free for scrolling
      renderer.setPixelRatio(dpr);
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);
      renderer.domElement.setAttribute("aria-hidden", "true");

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 200);
      const base = new THREE.Vector3(0, 13, 44);
      camera.position.copy(base);

      // Terrain grid.
      const COLS = 230;
      const ROWS = 120;
      const pos = new Float32Array(COLS * ROWS * 3);
      for (let r = 0, i = 0; r < ROWS; r++)
        for (let c = 0; c < COLS; c++, i += 3) {
          pos[i] = (c / (COLS - 1) - 0.5) * 150;
          pos[i + 1] = 0;
          pos[i + 2] = (r / (ROWS - 1) - 0.5) * 90 - 18;
        }
      const tGeo = new THREE.BufferGeometry();
      tGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const uniforms = { uTime: { value: 12 }, uPixel: { value: 1.6 * dpr } };
      const tMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: TERRAIN_VS,
        fragmentShader: TERRAIN_FS,
        transparent: true,
        depthWrite: false,
      });
      const terrain = new THREE.Points(tGeo, tMat);
      terrain.frustumCulled = false;
      scene.add(terrain);

      // Posts converging on the story.
      const N = 420;
      const fPos = new Float32Array(N * 3);
      const seeds = new Float32Array(N);
      for (let i = 0; i < N; i++) seeds[i] = (i + 0.5) / N;
      const fGeo = new THREE.BufferGeometry();
      fGeo.setAttribute("position", new THREE.BufferAttribute(fPos, 3));
      fGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
      const fMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FLOW_VS,
        fragmentShader: FLOW_FS,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const flow = new THREE.Points(fGeo, fMat);
      flow.frustumCulled = false;
      scene.add(flow);

      const look = new THREE.Vector3(0, 0, -8);
      const resize = () => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = "100%";
        renderer.domElement.style.height = "100%";
        camera.aspect = w / Math.max(1, h);
        // Narrow screens: pull back so the hill stays in frame.
        camera.position.z = base.z * Math.max(1, 1.25 / camera.aspect);
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);

      const pointer = { x: 0, y: 0 };
      const onMove = (e: PointerEvent) => {
        pointer.x = e.clientX / window.innerWidth - 0.5;
        pointer.y = e.clientY / window.innerHeight - 0.5;
      };
      window.addEventListener("pointermove", onMove, { passive: true });

      let raf = 0;
      let visible = true;
      const t0 = performance.now();
      const draw = (now: number) => {
        uniforms.uTime.value = 12 + (now - t0) / 1000;
        camera.position.x += (pointer.x * 6 - camera.position.x) * 0.04;
        camera.position.y += (base.y - pointer.y * 3 - camera.position.y) * 0.04;
        camera.lookAt(look);
        renderer.render(scene, camera);
      };
      const loop = (now: number) => {
        draw(now);
        if (visible && !document.hidden) raf = requestAnimationFrame(loop);
      };
      const resume = () => {
        cancelAnimationFrame(raf);
        if (!reduced && visible && !document.hidden) raf = requestAnimationFrame(loop);
      };
      const io = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        resume();
      });
      io.observe(el);
      document.addEventListener("visibilitychange", resume);

      if (reduced) {
        camera.lookAt(look);
        renderer.render(scene, camera);
      } else resume();
      setShown(true);

      cleanup = () => {
        cancelAnimationFrame(raf);
        io.disconnect();
        ro.disconnect();
        window.removeEventListener("pointermove", onMove);
        document.removeEventListener("visibilitychange", resume);
        tGeo.dispose();
        fGeo.dispose();
        tMat.dispose();
        fMat.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    };

    // Let the headline paint first.
    const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
    const handle = idle(() => void start());
    return () => {
      disposed = true;
      if (window.cancelIdleCallback && typeof handle === "number") window.cancelIdleCallback(handle);
      cleanup();
    };
  }, []);

  return (
    <div
      ref={host}
      className={cn("transition-opacity duration-[1400ms] ease-out", shown ? "opacity-100" : "opacity-0", className)}
    />
  );
}
