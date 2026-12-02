'use client';

import { useCallback, useEffect, useRef } from 'react';
import { COLUMN, TABLE_TYPES } from '@/lib/courtyard/constants';
import {
  columnGrid, entryPos, hexA, issues, numbering, snap, tableType, unionBox, unitRect, zones,
} from '@/lib/courtyard/geometry';
import type { Layout, TableTypeKey, Unit } from '@/lib/courtyard/types';

interface View { s: number; ox: number; oy: number; dpr: number }

export interface PlanCanvasProps {
  layout: Layout;
  selectedId: string | null;
  /** when set, a click places a new table of this size instead of selecting */
  pendingType: TableTypeKey | null;
  onSelect: (id: string | null) => void;
  onPlace: (x: number, z: number) => void;
  onMove: (id: string, x: number, z: number) => void;
  readOnly?: boolean;
  className?: string;
}

/**
 * Top-down editable plan. Canvas rather than SVG/DOM: a few hundred tables stay
 * smooth while dragging, and hit-testing in world units is trivial.
 */
export default function PlanCanvas({
  layout, selectedId, pendingType, onSelect, onPlace, onMove, readOnly, className,
}: PlanCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef<View>({ s: 0, ox: 0, oy: 0, dpr: 1 });
  const drag = useRef<{ id: string; dx: number; dz: number; moved: boolean } | null>(null);
  const ghost = useRef<{ x: number; z: number } | null>(null);

  // latest props for the imperative draw loop, without re-binding listeners
  const live = useRef({ layout, selectedId, pendingType, onSelect, onPlace, onMove, readOnly });
  live.current = { layout, selectedId, pendingType, onSelect, onPlace, onMove, readOnly };

  const fit = useCallback(() => {
    const wrap = wrapRef.current;
    const cv = canvasRef.current;
    if (!wrap || !cv) return;
    const r = wrap.getBoundingClientRect();
    // the pane can be hidden; keep the transform unusable rather than negative
    if (r.width < 40 || r.height < 40) { view.current.s = 0; return; }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    const U = unionBox(live.current.layout);
    const pad = Math.max(22, Math.min(40, Math.min(r.width, r.height) * 0.07));
    const s = Math.min((r.width - pad * 2) / U.w, (r.height - pad * 2) / U.d);
    view.current = {
      dpr, s,
      ox: (r.width - U.w * s) / 2,
      oy: (r.height - U.d * s) / 2,
    };
  }, []);

  const draw = useCallback(() => {
    const cv = canvasRef.current;
    const wrap = wrapRef.current;
    if (!cv || !wrap) return;
    const ctx = cv.getContext('2d');
    const V = view.current;
    if (!ctx || !(V.s > 0)) return;

    const { layout: L, selectedId: sel, pendingType: pend } = live.current;
    const r = wrap.getBoundingClientRect();
    const X = (x: number) => V.ox + x * V.s;
    const Z = (z: number) => V.oy + z * V.s;
    const font = getComputedStyle(document.body).fontFamily;

    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    ctx.clearRect(0, 0, r.width, r.height);

    const ZS = zones(L);
    for (const q of ZS) {
      const sx = X(q.x1); const sy = Z(q.z1);
      const sw = (q.x2 - q.x1) * V.s; const sh = (q.z2 - q.z1) * V.s;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, sw, sh);
      ctx.save();
      ctx.beginPath(); ctx.rect(sx, sy, sw, sh); ctx.clip();
      ctx.strokeStyle = 'rgba(0,0,0,.04)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let x = Math.ceil(q.x1); x < q.x2; x++) { ctx.moveTo(X(x), sy); ctx.lineTo(X(x), sy + sh); }
      for (let z = Math.ceil(q.z1); z < q.z2; z++) { ctx.moveTo(sx, Z(z)); ctx.lineTo(sx + sw, Z(z)); }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.beginPath();
      for (let x = Math.ceil(q.x1 / 5) * 5; x < q.x2; x += 5) { ctx.moveTo(X(x), sy); ctx.lineTo(X(x), sy + sh); }
      for (let z = Math.ceil(q.z1 / 5) * 5; z < q.z2; z += 5) { ctx.moveTo(sx, Z(z)); ctx.lineTo(sx + sw, Z(z)); }
      ctx.stroke();
      ctx.restore();
    }

    ctx.fillStyle = 'rgba(0,0,0,.18)';
    for (const c of columnGrid(L)) {
      ctx.fillRect(X(c.x) - (COLUMN * V.s) / 2, Z(c.z) - (COLUMN * V.s) / 2, COLUMN * V.s, COLUMN * V.s);
    }

    // shopfront ticks, so the hallway reads as the rental-space corridor
    const hall = ZS[1];
    ctx.strokeStyle = 'rgba(0,0,0,.16)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let x = hall.x1 + 2.8; x < hall.x2 - 0.5; x += 5.6) {
      const t = 7 * (V.s / 20 + 0.5);
      ctx.moveTo(X(x), Z(hall.z1)); ctx.lineTo(X(x), Z(hall.z1) - t);
      ctx.moveTo(X(x), Z(hall.z2)); ctx.lineTo(X(x), Z(hall.z2) + t);
    }
    ctx.stroke();

    ctx.strokeStyle = '#c7c7cc'; ctx.lineWidth = 1.5;
    for (const q of ZS) ctx.strokeRect(X(q.x1), Z(q.z1), (q.x2 - q.x1) * V.s, (q.z2 - q.z1) * V.s);
    // erase the shared edge so the two zones read as one walkable space
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(X(hall.x1), Z(hall.z1) + 1.4);
    ctx.lineTo(X(hall.x1), Z(hall.z2) - 1.4);
    ctx.stroke();

    ctx.fillStyle = '#86868b'; ctx.font = `600 10.5px ${font}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const q of ZS) {
      if ((q.x2 - q.x1) * V.s < 60) continue;
      ctx.fillText(q.label.toUpperCase(), X((q.x1 + q.x2) / 2), Z(q.id === 'hall' ? q.z1 - 1.1 : q.z1 + 0.9));
    }

    // entrance
    const e = entryPos(L);
    const half = e.half ?? 1.6;
    ctx.strokeStyle = '#34c759'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(X(e.x), Z(e.z - half)); ctx.lineTo(X(e.x), Z(e.z + half));
    ctx.stroke();
    ctx.fillStyle = '#1d8a3a'; ctx.font = `600 10px ${font}`;
    ctx.fillText('ENTRY', X(e.x + e.dx * 1.4), Z(e.z));

    // tables
    const num = numbering(L);
    const bad = new Set(issues(L).badIds);
    for (const u of L.units) {
      const R = unitRect(L, u);
      const v = u.vendor !== null ? L.vendors[u.vendor] : undefined;
      const sx = X(R.x1); const sy = Z(R.z1);
      const sw = R.w * V.s; const sh = R.d * V.s;
      ctx.fillStyle = v ? hexA(v.color, 0.88) : '#e5e5ea';
      ctx.strokeStyle = bad.has(u.id) ? '#ff3b30' : v ? v.color : '#aeaeb2';
      ctx.lineWidth = bad.has(u.id) ? 2 : 1;
      roundRect(ctx, sx, sy, sw, sh, Math.min(4, sw / 5, sh / 5));
      ctx.fill(); ctx.stroke();

      if (TABLE_TYPES[u.type].kind === 'stall') {
        ctx.strokeStyle = v ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.1)'; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(sx, sy); ctx.lineTo(sx + sw, sy + sh);
        ctx.moveTo(sx + sw, sy); ctx.lineTo(sx, sy + sh);
        ctx.stroke();
      }
      if (sw > 26 && sh > 13) {
        ctx.fillStyle = v ? '#fff' : '#1d1d1f';
        ctx.font = `600 ${Math.min(11, sh * 0.42)}px ${font}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(num[u.id], sx + sw / 2, sy + sh / 2);
      }
      if (u.id === sel) {
        ctx.strokeStyle = '#0071e3'; ctx.lineWidth = 2;
        roundRect(ctx, sx - 3, sy - 3, sw + 6, sh + 6, Math.min(6, sw / 4, sh / 4)); ctx.stroke();
      }
    }

    if (pend && ghost.current) {
      const t = tableType(L, pend);
      const gx = ghost.current.x; const gz = ghost.current.z;
      ctx.setLineDash([5, 4]); ctx.strokeStyle = '#0071e3'; ctx.lineWidth = 1.5;
      ctx.fillStyle = 'rgba(0,113,227,.1)';
      ctx.fillRect(X(gx - t.w / 2), Z(gz - t.d / 2), t.w * V.s, t.d * V.s);
      ctx.strokeRect(X(gx - t.w / 2), Z(gz - t.d / 2), t.w * V.s, t.d * V.s);
      ctx.setLineDash([]);
    }

    ctx.fillStyle = '#86868b'; ctx.font = `10.5px ${font}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillText(`${L.court.w.toFixed(2)} m`, X(L.court.w / 2), Z(L.court.d) + 16);
    ctx.fillText(`${L.hall.l.toFixed(2)} m`, X(L.court.w + L.hall.l / 2), Z(L.court.d) + 16);
  }, []);

  // size to the pane and redraw on any layout change
  useEffect(() => { fit(); draw(); });

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => { fit(); draw(); });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [fit, draw]);

  const toWorld = (clientX: number, clientY: number) => {
    const cv = canvasRef.current!;
    const r = cv.getBoundingClientRect();
    const V = view.current;
    return { x: (clientX - r.left - V.ox) / V.s, z: (clientY - r.top - V.oy) / V.s };
  };

  const hit = (x: number, z: number): Unit | null => {
    const L = live.current.layout;
    const us = L.units;
    for (let i = us.length - 1; i >= 0; i--) {
      const R = unitRect(L, us[i]);
      if (x >= R.x1 && x <= R.x2 && z >= R.z1 && z <= R.z2) return us[i];
    }
    return null;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (live.current.readOnly || !(view.current.s > 0)) return;
    const { x, z } = toWorld(e.clientX, e.clientY);
    if (live.current.pendingType) { live.current.onPlace(x, z); return; }
    const u = hit(x, z);
    if (u) {
      live.current.onSelect(u.id);
      drag.current = { id: u.id, dx: x - u.x, dz: z - u.z, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else {
      live.current.onSelect(null);
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (live.current.readOnly || !(view.current.s > 0)) return;
    const { x, z } = toWorld(e.clientX, e.clientY);
    if (live.current.pendingType) { ghost.current = { x, z }; draw(); return; }
    const d = drag.current;
    if (!d) return;
    d.moved = true;
    live.current.onMove(d.id, snap(x - d.dx), snap(z - d.dz));
  };

  const endDrag = () => { drag.current = null; };

  return (
    <div ref={wrapRef} className={className} style={{
      // let a className (e.g. .fill: absolute; inset: 0) position the pane; an inline
      // `relative` would override it and collapse the pane to 0px tall
      position: className ? undefined : 'relative',
      minWidth: 0,
      minHeight: 0,
    }}>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => { ghost.current = null; }}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
      />
    </div>
  );
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}
