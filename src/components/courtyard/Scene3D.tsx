'use client';

import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { COLUMN, FACADE_H } from '@/lib/courtyard/constants';
import {
  clamp, columnGrid, entryPos, numbering, shade, tableType, unitsBox, unitsOfVendor, zones,
} from '@/lib/courtyard/geometry';
import type { Layout, Unit } from '@/lib/courtyard/types';

/** 'mine' frames the highlighted vendor's tables (falls back to 'all'). */
export type CameraView = 'all' | 'court' | 'hall' | 'top' | 'eye' | 'mine';

export interface Scene3DProps {
  layout: Layout;
  /** vendor index to highlight; others are dimmed. null = normal admin view */
  highlightVendor?: number | null;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  view?: CameraView;
  /** bump to re-run the current view, so pressing the same button twice still moves the camera */
  viewNonce?: number;
  /** px of the viewport covered on the left by an overlay card, so framing can avoid it */
  insetLeft?: number;
  className?: string;
}

interface Orbit { tx: number; ty: number; tz: number; dist: number; yaw: number; pitch: number }

/**
 * Three.js view of the courtyard and hallway. Imperative on purpose: the scene is
 * built once and patched, so dragging a table does not rebuild the building.
 */
export default function Scene3D({
  layout, highlightVendor = null, selectedId = null, onSelect,
  view = 'all', viewNonce = 0, insetLeft = 0, className,
}: Scene3DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);

  const R = useRef<{
    renderer?: THREE.WebGLRenderer;
    scene?: THREE.Scene;
    cam?: THREE.PerspectiveCamera;
    shell?: THREE.Group;
    units?: THREE.Group;
    facades: { grp: THREE.Group; n: { x: number; z: number } }[];
    labels: HTMLDivElement[];
    orbit: Orbit;
    anim?: { from: Orbit; to: Orbit; t: number } | null;
    raf?: number;
    ready: boolean;
  }>({
    facades: [], labels: [],
    orbit: { tx: 12, ty: 0.9, tz: 6.7, dist: 40, yaw: -0.6, pitch: 0.7 },
    ready: false,
  });

  const live = useRef({ layout, highlightVendor, selectedId, onSelect, view, insetLeft });
  live.current = { layout, highlightVendor, selectedId, onSelect, view, insetLeft };

  /* ---------- materials ---------- */
  const M = {
    slab: () => new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.95 }),
    slab2: () => new THREE.MeshStandardMaterial({ color: '#c9c5bd', roughness: 0.95 }),
    wall: () => new THREE.MeshStandardMaterial({ color: '#ddd4c4', roughness: 0.9 }),
    col: () => new THREE.MeshStandardMaterial({ color: '#e6ded0', roughness: 0.85 }),
    glass: () => new THREE.MeshStandardMaterial({ color: '#2f4a56', roughness: 0.2, metalness: 0.5 }),
    ground: () => new THREE.MeshStandardMaterial({ color: '#e4e4e8', roughness: 1 }),
    roof: () => new THREE.MeshStandardMaterial({ color: '#b8b5ae', roughness: 1 }),
  };

  const box = (
    w: number, h: number, d: number, mat: THREE.Material,
    x: number, y: number, z: number, parent: THREE.Object3D,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const dispose = (o: THREE.Object3D) => {
    o.traverse((n) => {
      const mesh = n as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    });
  };

  /* ---------- camera ---------- */
  const placeCam = useCallback((t: { tx: number; ty: number; tz: number }, dist: number, yaw: number, pitch: number) => {
    const cam = R.current.cam!;
    cam.position.set(
      t.tx + dist * Math.cos(pitch) * Math.sin(yaw),
      t.ty + dist * Math.sin(pitch),
      t.tz + dist * Math.cos(pitch) * Math.cos(yaw),
    );
    cam.lookAt(t.tx, t.ty, t.tz);
    cam.updateMatrixWorld(true);
  }, []);

  /** Distance that fits `pts` in frame, whatever shape the pane is. */
  const fitDist = useCallback((
    t: { tx: number; ty: number; tz: number }, yaw: number, pitch: number, pts: THREE.Vector3[],
  ) => {
    const cam = R.current.cam!;
    const save = cam.position.clone();
    let d = 30;
    const v = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      placeCam(t, d, yaw, pitch);
      let m = 0; let behind = false;
      for (const q of pts) {
        v.copy(q).project(cam);
        if (v.z > 1) { behind = true; break; }
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y));
      }
      if (behind) { d *= 1.7; continue; }
      if (!Number.isFinite(m) || m <= 1e-6) break;
      const next = (d * m) / 0.9;
      if (Math.abs(next - d) < 0.15) { d = next; break; }
      d = clamp(next, 6, 160);
    }
    cam.position.copy(save);
    return clamp(d, 6, 160);
  }, [placeCam]);

  const corners = (x1: number, z1: number, x2: number, z2: number, yTop: number) => {
    const o: THREE.Vector3[] = [];
    for (const [x, z] of [[x1, z1], [x2, z1], [x1, z2], [x2, z2]] as [number, number][]) {
      o.push(new THREE.Vector3(x, 0, z), new THREE.Vector3(x, yTop, z));
    }
    return o;
  };

  /** Pick the angle that fills the pane best; a wide strip wants a flatter look. */
  const bestView = useCallback((
    base: { tx: number; ty: number; tz: number }, pts: THREE.Vector3[],
    lo: number, hi: number, pitches: number[],
  ) => {
    let best = { y: lo, p: pitches[0], d: Infinity };
    for (const p of pitches) {
      for (let y = lo; y <= hi + 1e-9; y += 0.06) {
        const d = fitDist(base, y, p, pts);
        if (d < best.d) best = { y, p, d };
      }
    }
    return best;
  }, [fitDist]);

  /** Slide the framing sideways so stalls do not hide under an overlay card. */
  const clearOfCard = useCallback((T: Orbit): Orbit => {
    const wrap = wrapRef.current;
    const inset = live.current.insetLeft;
    if (!wrap || !inset) return T;
    const r = wrap.getBoundingClientRect();
    if (r.width < 640) return T;
    const pxPerM = (r.height / 2) / (T.dist * Math.tan((R.current.cam!.fov * Math.PI) / 360));
    if (!Number.isFinite(pxPerM) || pxPerM <= 0) return T;
    const shift = (inset + 30) / 2 / pxPerM;
    return {
      ...T,
      tx: T.tx - Math.cos(T.yaw) * shift,
      tz: T.tz + Math.sin(T.yaw) * shift,
      dist: T.dist * 1.07,
    };
  }, []);

  const flyTo = (T: Orbit, instant?: boolean) => {
    if (instant) { R.current.orbit = { ...T }; applyOrbit(); R.current.anim = null; return; }
    R.current.anim = { from: { ...R.current.orbit }, to: T, t: 0 };
  };

  const applyOrbit = useCallback(() => {
    const o = R.current.orbit;
    placeCam(o, o.dist, o.yaw, o.pitch);
  }, [placeCam]);

  const setCam = useCallback((kind: CameraView, instant?: boolean) => {
    if (!R.current.ready) return;
    const L = live.current.layout;
    const ZS = zones(L);
    const U = { x1: 0, z1: 0, x2: Math.max(...ZS.map((z) => z.x2)), z2: Math.max(...ZS.map((z) => z.z2)) };
    const area = kind === 'court' ? ZS[0] : kind === 'hall' ? ZS[1] : U;
    const ctr = { x: (area.x1 + area.x2) / 2, z: (area.z1 + area.z2) / 2 };

    if (kind === 'eye') {
      const hv = live.current.highlightVendor;
      const bb = hv !== null ? unitsBox(L, unitsOfVendor(L, hv), 0) : null;
      if (bb) {
        // stand a few metres off the vendor's own tables, at eye height
        flyTo(clearOfCard({
          tx: (bb.x1 + bb.x2) / 2, ty: 1.4, tz: (bb.z1 + bb.z2) / 2,
          yaw: -0.55, pitch: 0.12, dist: Math.max(7, Math.max(bb.w, bb.d) * 1.2 + 4),
        }), instant);
        return;
      }
      const q = ZS[0];
      flyTo(clearOfCard({
        tx: (q.x1 + q.x2) / 2, ty: 1.5, tz: (q.z1 + q.z2) / 2,
        yaw: -0.55, pitch: 0.1, dist: 13,
      }), instant);
      return;
    }
    const base = { tx: ctr.x, ty: kind === 'top' ? 0 : 0.9, tz: ctr.z };
    const pts = corners(area.x1, area.z1, area.x2, area.z2, kind === 'top' ? 0.4 : 3.6);
    const b = kind === 'top'
      ? bestView(base, pts, -1.3, -0.02, [1.22])
      : bestView(base, pts, -1.25, -0.22, [0.56, 0.7, 0.88, 1.04]);
    flyTo(clearOfCard({ ...base, yaw: b.y, pitch: b.p, dist: b.d * 1.02 }), instant);
  }, [bestView, clearOfCard]);

  const focusVendor = useCallback((instant?: boolean) => {
    const L = live.current.layout;
    const vi = live.current.highlightVendor;
    if (vi === null) { setCam('all', instant); return; }
    const mine = unitsOfVendor(L, vi);
    const bb = unitsBox(L, mine);
    if (!bb) { setCam('all', instant); return; }
    const base = { tx: (bb.x1 + bb.x2) / 2, ty: 0.8, tz: (bb.z1 + bb.z2) / 2 };
    const b = bestView(base, corners(bb.x1, bb.z1, bb.x2, bb.z2, 3.0), -1.25, -0.22, [0.42, 0.56, 0.72, 0.9]);
    flyTo(clearOfCard({ ...base, yaw: b.y, pitch: b.p, dist: Math.max(9, b.d * 1.05) }), instant);
  }, [bestView, clearOfCard, setCam]);

  /** Apply whichever view is current. */
  const frame = useCallback((instant?: boolean) => {
    if (live.current.view === 'mine') focusVendor(instant);
    else setCam(live.current.view, instant);
  }, [focusVendor, setCam]);

  /* ---------- building shell ---------- */
  const buildShell = useCallback(() => {
    const scene = R.current.scene!;
    const L = live.current.layout;
    const G = new THREE.Group();
    scene.add(G);
    const ZS = zones(L);
    const hall = ZS[1];
    const H = FACADE_H;
    const T = 0.5;

    const gp = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), M.ground());
    gp.rotation.x = -Math.PI / 2; gp.position.y = -0.3; gp.receiveShadow = true;
    G.add(gp);

    for (const q of ZS) {
      const w = q.x2 - q.x1; const d = q.z2 - q.z1;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), M.slab());
      slab.position.set((q.x1 + q.x2) / 2, -0.15, (q.z1 + q.z2) / 2);
      slab.receiveShadow = true;
      G.add(slab);
      for (let x = q.x1; x < q.x2 - 0.01; x += 2.5) {
        const bw = Math.min(2.5, q.x2 - x);
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(bw - 0.06, 0.02, d - 0.06),
          new THREE.MeshStandardMaterial({
            color: Math.round(x / 2.5) % 2 ? '#e6e3dc' : '#dcd8d0', roughness: 0.95,
          }),
        );
        b.position.set(x + bw / 2, 0.01, (q.z1 + q.z2) / 2);
        b.receiveShadow = true;
        G.add(b);
      }
    }

    /* Facades as wall runs, not deep blocks: a block's roof fills the frame at any
       normal viewing angle and hides the space. Each run hides itself when it sits
       between the camera and the court -- the usual architectural cutaway. */
    const XW = L.court.w;
    const Lx = hall.x2;
    const runs = [
      { x1: 0, z1: 0, x2: XW, z2: 0, n: { x: 0, z: -1 } },
      { x1: 0, z1: L.court.d, x2: XW, z2: L.court.d, n: { x: 0, z: 1 } },
      { x1: 0, z1: 0, x2: 0, z2: L.court.d, n: { x: -1, z: 0 } },
      { x1: XW, z1: 0, x2: XW, z2: hall.z1, n: { x: 1, z: 0 } },
      { x1: XW, z1: hall.z2, x2: XW, z2: L.court.d, n: { x: 1, z: 0 } },
      { x1: XW, z1: hall.z1, x2: Lx, z2: hall.z1, n: { x: 0, z: -1 }, shop: true },
      { x1: XW, z1: hall.z2, x2: Lx, z2: hall.z2, n: { x: 0, z: 1 }, shop: true },
    ];
    R.current.facades = [];
    for (const sg of runs) {
      const horiz = Math.abs(sg.z2 - sg.z1) < 1e-6;
      const len = horiz ? Math.abs(sg.x2 - sg.x1) : Math.abs(sg.z2 - sg.z1);
      if (len < 0.2) continue;
      const cx = (sg.x1 + sg.x2) / 2 + (sg.n.x * T) / 2;
      const cz = (sg.z1 + sg.z2) / 2 + (sg.n.z * T) / 2;
      const w = horiz ? len : T;
      const d = horiz ? T : len;
      const grp = new THREE.Group();
      G.add(grp);
      box(w, H, d, M.wall(), cx, H / 2, cz, grp);
      box(w + 0.22, 0.34, d + 0.22, M.roof(), cx, H + 0.17, cz, grp);
      box(w - 0.06, 0.18, d - 0.06, M.slab2(), cx, 3.52, cz, grp);
      const gx = cx - sg.n.x * (T / 2 + 0.07);
      const gz = cz - sg.n.z * (T / 2 + 0.07);
      const gw = Math.max(0.4, len - 0.9);
      for (let lv = 0; lv < 2; lv++) {
        const m = new THREE.Mesh(
          new THREE.BoxGeometry(horiz ? gw : 0.12, 2.0, horiz ? 0.12 : gw), M.glass(),
        );
        m.position.set(gx, lv === 0 ? 1.9 : 5.1, gz);
        grp.add(m);
      }
      if (sg.shop) {
        for (let t = 2.8; t < len - 0.4; t += 5.6) {
          const mx = horiz ? Math.min(sg.x1, sg.x2) + t : gx;
          const mz = horiz ? gz : Math.min(sg.z1, sg.z2) + t;
          box(horiz ? 0.16 : 0.2, 3.2, horiz ? 0.2 : 0.16, M.col(), mx, 1.6, mz, grp);
        }
      }
      R.current.facades.push({ grp, n: sg.n });
    }

    for (const c of columnGrid(L)) {
      const edge = c.x < 0.01 || c.x > L.court.w - 0.01 || c.z < 0.01 || c.z > L.court.d - 0.01;
      if (!edge) continue;
      if (c.x > L.court.w - 0.01 && c.z > hall.z1 - 0.3 && c.z < hall.z2 + 0.3) continue;
      box(COLUMN, 3.4, COLUMN, M.col(), c.x, 1.7, c.z, G);
      box(COLUMN + 0.18, 0.22, COLUMN + 0.18, M.col(), c.x, 3.45, c.z, G);
    }

    const e = entryPos(L);
    const em = new THREE.Mesh(
      new THREE.PlaneGeometry(Math.min(3.2, (e.half ?? 1.6) * 2), 1.6),
      new THREE.MeshStandardMaterial({ color: '#4f9a63', roughness: 1, transparent: true, opacity: 0.55 }),
    );
    em.rotation.x = -Math.PI / 2; em.rotation.z = Math.PI / 2;
    em.position.set(e.x + e.dx * 1.0, 0.03, e.z);
    G.add(em);

    R.current.shell = G;
  }, []);

  /* ---------- tables ---------- */
  const buildUnit = useCallback((u: Unit): THREE.Group => {
    const L = live.current.layout;
    const hv = live.current.highlightVendor;
    const t = tableType(L, u.type);
    const v = u.vendor !== null ? L.vendors[u.vendor] : undefined;
    const mine = hv !== null && u.vendor === hv;
    const dim = hv !== null && !mine;
    const col = v ? v.color : '#9aa0a6';

    const canopyCol = dim ? '#9f9b94' : v ? shade(col, 0.06) : '#b9bcc0';
    const bandCol = dim ? '#827e78' : v ? shade(col, -0.28) : '#7e8287';
    const topCol = dim ? '#8d8a84' : v ? shade(col, -0.06) : '#8f9297';

    const g = new THREE.Group();
    g.position.set(u.x, 0, u.z);
    g.rotation.y = (-(u.rot || 0) * Math.PI) / 180;
    g.userData.unitId = u.id;

    const topMat = new THREE.MeshStandardMaterial({
      color: topCol, roughness: 0.6,
      emissive: new THREE.Color(mine ? col : '#000'),
      emissiveIntensity: mine ? 0.3 : 0,
    });
    const legMat = new THREE.MeshStandardMaterial({ color: dim ? '#8b8781' : '#47433d', roughness: 0.7, metalness: 0.25 });
    const clothMat = new THREE.MeshStandardMaterial({ color: dim ? '#a5a199' : '#f1ece2', roughness: 0.95 });

    const TH = 0.75;
    const tw = t.w;
    const td = t.d;
    box(tw, 0.06, td, topMat, 0, TH, 0, g);
    box(tw - 0.04, 0.42, td - 0.04, clothMat, 0, TH - 0.24, 0, g);
    box(tw + 0.03, 0.03, td + 0.03,
      new THREE.MeshStandardMaterial({ color: bandCol, roughness: 0.7 }), 0, TH - 0.035, 0, g);
    const lx = tw / 2 - 0.08;
    const lz = td / 2 - 0.08;
    for (const [px, pz] of [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]] as [number, number][]) {
      box(0.05, TH, 0.05, legMat, px, TH / 2, pz, g);
    }

    if (t.kind === 'stall') {
      const PH = 2.35;
      const postMat = new THREE.MeshStandardMaterial({ color: dim ? '#8b8781' : '#4a453e', roughness: 0.6, metalness: 0.3 });
      const ax = tw / 2 - 0.06;
      const az = td / 2 - 0.06;
      for (const [px, pz] of [[-ax, -az], [ax, -az], [-ax, az], [ax, az]] as [number, number][]) {
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, PH, 10), postMat);
        m.position.set(px, PH / 2, pz); m.castShadow = true; g.add(m);
      }
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry((tw / 2) * Math.SQRT2 * 1.12, 0.72, 4),
        new THREE.MeshStandardMaterial({ color: canopyCol, roughness: 0.88, side: THREE.DoubleSide }),
      );
      roof.rotation.y = Math.PI / 4;
      roof.position.y = PH + 0.36;
      roof.scale.set(1, 1, td / tw || 1);
      roof.castShadow = true;
      g.add(roof);
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(tw + 0.16, 0.18, td + 0.16),
        new THREE.MeshStandardMaterial({
          color: bandCol, roughness: 0.75,
          emissive: new THREE.Color(mine ? col : '#000'),
          emissiveIntensity: mine ? 0.3 : 0,
        }),
      );
      band.position.y = PH + 0.02; band.castShadow = true; g.add(band);
      box(tw - 0.1, 1.5, 0.04, clothMat, 0, 1.5 / 2 + 0.5, -td / 2 + 0.05, g);
    }

    if (mine) {
      const bh = 3.8;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, bh, 8),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32, depthWrite: false }),
      );
      beam.position.y = bh / 2; g.add(beam);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(tw, td) * 0.62, Math.max(tw, td) * 0.72, 48),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; ring.name = 'pulse';
      g.add(ring);
    }
    return g;
  }, []);

  const syncUnits = useCallback(() => {
    const grp = R.current.units;
    if (!grp) return;
    while (grp.children.length) {
      const c = grp.children.pop()!;
      dispose(c);
    }
    for (const u of live.current.layout.units) grp.add(buildUnit(u));

    // one DOM label per table
    const layer = labelsRef.current!;
    const need = live.current.layout.units.length <= 140 ? live.current.layout.units.length : 0;
    while (R.current.labels.length < need) {
      const d = document.createElement('div');
      d.className = 'cy-lab';
      layer.appendChild(d);
      R.current.labels.push(d);
    }
    R.current.labels.forEach((d, i) => { d.style.display = i < need ? 'block' : 'none'; });
  }, [buildUnit]);

  /* ---------- labels ---------- */
  const updateLabels = useCallback(() => {
    const wrap = wrapRef.current;
    const cam = R.current.cam;
    if (!wrap || !cam || !R.current.labels.length) return;
    const L = live.current.layout;
    const hv = live.current.highlightVendor;
    const sel = live.current.selectedId;
    const num = numbering(L);
    const r = wrap.getBoundingClientRect();
    const v = new THREE.Vector3();

    type Cand = { d: HTMLDivElement; mine: boolean; sel: boolean; text: string; x: number; y: number; z: number; w: number; h: number };
    const cand: Cand[] = [];
    let named = false;

    L.units.forEach((u, i) => {
      const d = R.current.labels[i];
      if (!d) return;
      const mine = hv !== null && u.vendor === hv;
      const t = tableType(L, u.type);
      v.set(u.x, t.kind === 'stall' ? 3.1 : 1.15, u.z).project(cam);
      if (v.z > 1) { d.style.display = 'none'; return; }
      const vend = u.vendor !== null ? L.vendors[u.vendor] : undefined;
      // the vendor's name is spelled out once, on their first table; the rest are numbers
      const withName = mine && !named && r.width >= 700 && !!vend;
      if (withName) named = true;
      const text = withName ? `${num[u.id]} · ${vend!.name}` : num[u.id];
      cand.push({
        d, mine, sel: u.id === sel, text,
        x: (v.x * 0.5 + 0.5) * r.width,
        y: (-v.y * 0.5 + 0.5) * r.height,
        z: v.z, w: text.length * 6.6 + 16, h: 18,
      });
    });

    cand.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(b.sel) - Number(a.sel) || a.z - b.z);
    const kept: { x1: number; x2: number; y1: number; y2: number }[] = [];
    for (const c of cand) {
      const x1 = c.x - c.w / 2; const x2 = c.x + c.w / 2;
      const y1 = c.y - c.h; const y2 = c.y;
      const clash = kept.some((k) => x1 < k.x2 && x2 > k.x1 && y1 < k.y2 && y2 > k.y1);
      if (clash && !c.sel) { c.d.style.display = 'none'; continue; }
      kept.push({ x1, x2, y1, y2 });
      c.d.style.display = 'block';
      c.d.style.left = `${c.x}px`;
      c.d.style.top = `${c.y}px`;
      if (c.d.textContent !== c.text) c.d.textContent = c.text;
      const cls = `cy-lab${c.mine ? ' me' : ''}`;
      if (c.d.className !== cls) c.d.className = cls;
      c.d.style.opacity = String(hv !== null ? (c.mine ? 1 : 0.42) : c.sel ? 1 : 0.8);
    }
  }, []);

  /* ---------- resize ---------- */
  const resize = useCallback(() => {
    const wrap = wrapRef.current;
    const { renderer, cam } = R.current;
    if (!wrap || !renderer || !cam) return;
    const r = wrap.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    renderer.setSize(r.width, r.height, false);
    cam.aspect = r.width / r.height;
    cam.updateProjectionMatrix();
    if (!R.current.anim) frame(true);
  }, [frame]);

  /* ---------- mount ---------- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#eef0f4');
    scene.fog = new THREE.Fog('#eef0f4', 80, 240);
    const cam = new THREE.PerspectiveCamera(46, 1, 0.1, 800);

    scene.add(new THREE.HemisphereLight('#f4f7fb', '#b9b6af', 1.1));
    const sun = new THREE.DirectionalLight('#fff0d8', 1.3);
    sun.position.set(-26, 38, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 30, bottom: -30, near: 1, far: 150 });
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    const fill = new THREE.DirectionalLight('#cfddf0', 0.22);
    fill.position.set(22, 14, -18);
    scene.add(fill);

    R.current.renderer = renderer;
    R.current.scene = scene;
    R.current.cam = cam;
    R.current.units = new THREE.Group();
    scene.add(R.current.units);
    R.current.ready = true;

    buildShell();
    syncUnits();
    resize();
    frame(true);

    const loop = (t: number) => {
      R.current.raf = requestAnimationFrame(loop);
      const a = R.current.anim;
      if (a) {
        a.t = Math.min(1, a.t + 0.022);
        const k = 1 - (1 - a.t) ** 3;
        (['tx', 'ty', 'tz', 'dist', 'yaw', 'pitch'] as const).forEach((key) => {
          R.current.orbit[key] = a.from[key] + (a.to[key] - a.from[key]) * k;
        });
        applyOrbit();
        if (a.t >= 1) R.current.anim = null;
      }
      // hide whichever facades stand between the camera and the space
      const L = live.current.layout;
      const dx = cam.position.x - L.court.w / 2;
      const dz = cam.position.z - L.court.d / 2;
      for (const f of R.current.facades) f.grp.visible = f.n.x * dx + f.n.z * dz <= 0.5;

      const pulse = 0.55 + 0.45 * Math.sin(t * 0.004);
      R.current.units!.traverse((o) => {
        if (o.name === 'pulse') {
          const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial;
          m.opacity = 0.35 + 0.5 * pulse;
          o.scale.setScalar(1 + 0.07 * pulse);
        }
      });
      updateLabels();
      renderer.render(scene, cam);
    };
    R.current.raf = requestAnimationFrame(loop);

    return () => {
      if (R.current.raf) cancelAnimationFrame(R.current.raf);
      R.current.ready = false;
      dispose(scene);
      renderer.dispose();
      R.current.labels.forEach((d) => d.remove());
      R.current.labels = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- react to prop changes ---------- */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => resize());
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [resize]);

  // the building only changes when its dimensions or entrance do
  useEffect(() => {
    if (!R.current.ready) return;
    if (R.current.shell) { R.current.scene!.remove(R.current.shell); dispose(R.current.shell); }
    R.current.facades = [];
    buildShell();
    frame(true);
  }, [layout.court.w, layout.court.d, layout.hall.l, layout.hall.w, layout.entry, buildShell, frame]);

  // tables change far more often
  useEffect(() => {
    if (R.current.ready) syncUnits();
  }, [layout.units, layout.vendors, layout.sizes, highlightVendor, syncUnits]);

  // fly to the chosen view; viewNonce re-fires it when the same button is pressed again
  useEffect(() => {
    if (R.current.ready) frame(false);
  }, [view, viewNonce, highlightVendor, frame]);

  /* ---------- picking + orbit ---------- */
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const mode = useRef<'rot' | 'pan' | 'pinch' | null>(null);
  const last = useRef({ x: 0, y: 0, pinch: 0 });

  const pinchDist = () => {
    const a = [...pointers.current.values()];
    return a.length < 2 ? 1 : Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
  };

  const pick = (clientX: number, clientY: number) => {
    const wrap = wrapRef.current!;
    const { cam, units } = R.current;
    if (!cam || !units || !live.current.onSelect) return;
    const r = wrap.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / r.width) * 2 - 1,
      -((clientY - r.top) / r.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, cam);
    const hits = ray.intersectObjects(units.children, true);
    if (!hits.length) return;
    let o: THREE.Object3D | null = hits[0].object;
    while (o && o.userData.unitId === undefined) o = o.parent;
    if (o) live.current.onSelect(o.userData.unitId as string);
  };

  return (
    <div ref={wrapRef} className={className} style={{
        // a className (e.g. .fill) sets its own positioning; an inline `relative` would
        // override `absolute; inset: 0` and collapse the pane to 0px tall
        position: className ? undefined : 'relative',
        minWidth: 0,
        minHeight: 0,
      }}>
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          e.currentTarget.setPointerCapture(e.pointerId);
          if (pointers.current.size === 1) {
            mode.current = e.button === 2 || e.shiftKey ? 'pan' : 'rot';
            last.current = { ...last.current, x: e.clientX, y: e.clientY };
            if (e.button === 0) pick(e.clientX, e.clientY);
          } else if (pointers.current.size === 2) {
            mode.current = 'pinch';
            last.current.pinch = pinchDist();
          }
          R.current.anim = null;
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const o = R.current.orbit;
          if (mode.current === 'pinch' && pointers.current.size === 2) {
            const d = pinchDist();
            o.dist = clamp((o.dist * last.current.pinch) / d, 5, 140);
            last.current.pinch = d;
            applyOrbit();
            return;
          }
          if (!mode.current || pointers.current.size !== 1) return;
          const dx = e.clientX - last.current.x;
          const dy = e.clientY - last.current.y;
          last.current = { ...last.current, x: e.clientX, y: e.clientY };
          if (mode.current === 'rot') {
            o.yaw -= dx * 0.006;
            o.pitch = clamp(o.pitch + dy * 0.005, 0.03, 1.45);
          } else {
            const s = o.dist * 0.0016;
            o.tx -= (dx * Math.cos(o.yaw) - dy * Math.sin(o.yaw) * Math.sin(o.pitch)) * s;
            o.tz += (dx * Math.sin(o.yaw) + dy * Math.cos(o.yaw) * Math.sin(o.pitch)) * s;
          }
          applyOrbit();
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          mode.current = pointers.current.size === 1 ? 'rot' : null;
        }}
        onPointerCancel={(e) => { pointers.current.delete(e.pointerId); mode.current = null; }}
        onWheel={(e) => {
          R.current.anim = null;
          const o = R.current.orbit;
          o.dist = clamp(o.dist * (1 + Math.sign(e.deltaY) * 0.09), 5, 140);
          applyOrbit();
        }}
      />
      <div ref={labelsRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }} />
    </div>
  );
}

/** Imperative handle for parents that need to drive the camera. */
export type { Orbit };
