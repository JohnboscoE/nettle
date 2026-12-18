import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { DESKS, HOLD_SECONDS, MORPH_SECONDS, POOL, STAGE_COUNT, createModel, easeInOut, fillStage, type Stage } from './particles';

interface Props {
  stage: number;
  onAdvance: (next: number) => void;
  onUnsupported: () => void;
}

function spriteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function ParticleField({ stage, onAdvance, onUnsupported }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const labelEls = useRef<Array<HTMLSpanElement | null>>([]);
  const stageRef = useRef(stage);
  const advanceRef = useRef(onAdvance);
  stageRef.current = stage;
  advanceRef.current = onAdvance;

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
    } catch {
      onUnsupported();
      return;
    }
    const narrow = window.innerWidth < 768;
    const N = narrow ? 2500 : 6000;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    const group = new THREE.Group();
    scene.add(group);

    const model = createModel(N);
    const posA = new Float32Array(N * 3);
    const colA = new Float32Array(N * 3);
    const posB = new Float32Array(N * 3);
    const colB = new Float32Array(N * 3);
    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', colAttr);
    const map = spriteTexture();
    const material = new THREE.PointsMaterial({
      size: narrow ? 0.13 : 0.11,
      map,
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    group.add(points);

    const resize = () => {
      const w = Math.max(el.clientWidth, 1);
      const h = Math.max(el.clientHeight, 1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const wide = w / h > 1.2;
      camera.fov = wide ? 45 : 52;
      // On wide screens shift the whole view in screen space so the network sits right of the
      // headline (no off-axis orbit), instead of moving the group and fighting the camera's lookAt.
      if (wide) camera.setViewOffset(w, h, -Math.round(w * 0.2), 0, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
      group.position.set(0, wide ? 0 : -2.4, 0);
      group.scale.setScalar(wide ? 0.7 : 0.8);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(el);

    const tmp = new THREE.Vector3();
    const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    const onPointer = (e: PointerEvent) => {
      mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
      mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    // morph state
    let from: Stage = 0;
    let to: Stage = (stageRef.current % STAGE_COUNT) as Stage;
    let morphP = to === from ? 1 : 0;
    let frozen = false;
    let sinceChange = 0;
    let simTime = 0;

    let raf = 0;
    let visible = true;
    let tabShown = !document.hidden;
    let last = 0;
    let running = false;

    const frame = (now: number) => {
      raf = 0;
      if (!running) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      simTime += dt;

      const wanted = (stageRef.current % STAGE_COUNT) as Stage;
      if (wanted !== to) {
        if (morphP < 1) {
          posA.set(posAttr.array as Float32Array);
          colA.set(colAttr.array as Float32Array);
          frozen = true;
        } else {
          from = to;
          frozen = false;
        }
        to = wanted;
        morphP = 0;
        sinceChange = 0;
      } else {
        sinceChange += dt;
        if (morphP >= 1 && sinceChange > MORPH_SECONDS + HOLD_SECONDS) advanceRef.current((to + 1) % STAGE_COUNT);
      }
      if (morphP < 1) morphP = Math.min(1, morphP + dt / MORPH_SECONDS);

      const pa = posAttr.array as Float32Array;
      const ca = colAttr.array as Float32Array;
      fillStage(model, to, simTime, posB, colB);
      if (morphP < 1) {
        if (!frozen) fillStage(model, from, simTime, posA, colA);
        for (let i = 0; i < N; i++) {
          // per-particle stagger so the morph dissolves rather than slides
          const e = easeInOut(Math.min(1, Math.max(0, (morphP * 1.35 - model.delay[i] * 0.35))));
          for (let a = 0; a < 3; a++) {
            const k = i * 3 + a;
            pa[k] = posA[k] + (posB[k] - posA[k]) * e;
            ca[k] = colA[k] + (colB[k] - colA[k]) * e;
          }
        }
        if (morphP >= 1) {
          from = to;
          frozen = false;
        }
      } else {
        pa.set(posB);
        ca.set(colB);
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      mouse.sx += (mouse.x - mouse.sx) * 0.04;
      mouse.sy += (mouse.y - mouse.sy) * 0.04;
      const ang = 0.55 * Math.sin(simTime * 0.12) + mouse.sx * 0.25;
      const R = 12;
      camera.position.set(Math.sin(ang) * R, 2.2 - mouse.sy * 1.2, Math.cos(ang) * R);
      camera.lookAt(group.position.x * 0.6, group.position.y * 0.6, 0);
      renderer.render(scene, camera);

      // node labels: visible in Tangle (amber) and Net (mint), fading with the morph
      const e = morphP < 1 ? easeInOut(morphP) : 1;
      const weight = (s: number) => (morphP < 1 ? (to === s ? e : 0) + (from === s ? 1 - e : 0) : to === s ? 1 : 0);
      const w0 = Math.min(1, weight(0));
      const w2 = Math.min(1, weight(2));
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      for (let n = 0; n <= POOL; n++) {
        const lab = labelEls.current[n];
        if (!lab) continue;
        const op = n === POOL ? w2 : Math.max(w0, w2);
        if (op < 0.02) {
          lab.style.opacity = '0';
          continue;
        }
        const nx = model.nodes[n * 3];
        const ny = model.nodes[n * 3 + 1];
        const nz = model.nodes[n * 3 + 2];
        const rl = Math.hypot(nx, ny) || 1;
        // push the label outward from the ring (pool label sits above its cluster)
        const off = n === POOL ? 0 : 0.7;
        tmp.set(nx + (nx / rl) * off, ny + (ny / rl) * off + (n === POOL ? 0.7 : 0), nz);
        tmp.applyMatrix4(group.matrixWorld).project(camera);
        lab.style.transform = `translate(${((tmp.x * 0.5 + 0.5) * cw).toFixed(1)}px, ${((-tmp.y * 0.5 + 0.5) * ch).toFixed(1)}px) translate(-50%, -50%)`;
        lab.style.opacity = String(op);
        lab.style.color = n === POOL || w2 >= w0 ? '#5eead4' : '#f5b14c';
      }
      raf = requestAnimationFrame(frame);
    };

    const sync = () => {
      const should = visible && tabShown;
      if (should && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!should && running) {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    const onVis = () => {
      tabShown = !document.hidden;
      sync();
    };
    document.addEventListener('visibilitychange', onVis);
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver((entries) => {
            visible = entries[entries.length - 1].isIntersecting;
            sync();
          })
        : null;
    io?.observe(el);
    sync();

    return () => {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pointermove', onPointer);
      group.remove(points);
      geometry.dispose();
      material.dispose();
      map.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="absolute inset-0" aria-hidden="true" data-testid="particle-field">
      <div ref={host} className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {[...DESKS, 'pool'].map((label, n) => (
          <span
            key={label}
            ref={(el) => {
              labelEls.current[n] = el;
            }}
            className="absolute left-0 top-0 text-xs font-medium tracking-wide opacity-0 md:text-sm"
            style={{ fontFamily: "'Geist Mono Variable', ui-monospace, SFMono-Regular, monospace", textShadow: '0 0 8px #05070d, 0 0 3px #05070d' }}
          >
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
