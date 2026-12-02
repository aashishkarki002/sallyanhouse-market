'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Scene3D, { type CameraView } from './Scene3D';
import { numbering, tableType, unitRect, unitsOfVendor, zoneOf, zones } from '@/lib/courtyard/geometry';
import type { Layout } from '@/lib/courtyard/types';
import styles from './courtyard.module.css';

export interface VendorViewProps {
  layout: Layout;
  vendorIndex: number;
}

/** Read-only view a vendor opens from their link. */
export default function VendorView({ layout, vendorIndex }: VendorViewProps) {
  const [view, setViewState] = useState<CameraView>('mine');
  const [viewNonce, setViewNonce] = useState(0);
  // pressing the active button again still re-centres the camera
  const setView = (v: CameraView) => { setViewState(v); setViewNonce((n) => n + 1); };
  const [open, setOpen] = useState(true);
  const [compact, setCompact] = useState(false);
  const miniRef = useRef<HTMLCanvasElement>(null);

  const vendor = layout.vendors[vendorIndex];
  const mine = unitsOfVendor(layout, vendorIndex);
  const num = numbering(layout);
  const area = mine.reduce((s, u) => { const R = unitRect(layout, u); return s + R.w * R.d; }, 0);
  const spaces = [...new Set(mine.map((u) => zoneOf(layout, u)?.label).filter(Boolean))].join(' + ');

  useEffect(() => {
    const check = () => setCompact(Math.min(window.innerWidth, window.innerHeight) < 680);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => { setOpen(!compact); }, [compact]);

  const drawMini = useCallback(() => {
    const c = miniRef.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.max(1, r.width * dpr);
    c.height = Math.max(1, r.height * dpr);
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r.width, r.height);

    const ZS = zones(layout);
    const ux = Math.max(...ZS.map((z) => z.x2));
    const uz = Math.max(...ZS.map((z) => z.z2));
    const pad = 10;
    const s = Math.min((r.width - pad * 2) / ux, (r.height - pad * 2) / uz);
    const ox = (r.width - ux * s) / 2;
    const oy = (r.height - uz * s) / 2;
    const mx = (x: number) => ox + x * s;
    const mz = (z: number) => oy + z * s;

    for (const q of ZS) {
      g.fillStyle = '#f2f2f5';
      g.fillRect(mx(q.x1), mz(q.z1), (q.x2 - q.x1) * s, (q.z2 - q.z1) * s);
      g.strokeStyle = '#d2d2d7'; g.lineWidth = 1;
      g.strokeRect(mx(q.x1), mz(q.z1), (q.x2 - q.x1) * s, (q.z2 - q.z1) * s);
    }
    for (const u of layout.units) {
      const R = unitRect(layout, u);
      const isMine = u.vendor === vendorIndex;
      g.fillStyle = isMine ? vendor?.color ?? '#0071e3' : 'rgba(0,0,0,.14)';
      g.fillRect(mx(R.x1), mz(R.z1), Math.max(2, R.w * s), Math.max(2, R.d * s));
      if (isMine) {
        g.strokeStyle = '#1d1d1f'; g.lineWidth = 1.2;
        g.strokeRect(mx(R.x1) - 1.5, mz(R.z1) - 1.5, R.w * s + 3, R.d * s + 3);
      }
    }
  }, [layout, vendorIndex, vendor]);

  useEffect(() => { if (open) drawMini(); }, [open, drawMini]);

  return (
    <div className={styles.vendorWrap}>
      <Scene3D
        layout={layout}
        highlightVendor={vendorIndex}
        view={view}
        viewNonce={viewNonce}
        insetLeft={compact ? 0 : 300}
        className={styles.fill}
      />

      <div className={`${styles.card} ${compact ? styles.cardBottom : ''}`}>
        <div className={styles.eyebrow}>Sallyan House</div>
        <h2 className={styles.cardTitle}>{vendor?.name ?? 'Stall not assigned'}</h2>
        <p className={styles.cardSub}>
          {mine.length
            ? `${mine.length} table${mine.length === 1 ? '' : 's'} · ${area.toFixed(1)} m² · ${spaces}, ground floor`
            : 'No tables allocated to you yet in this layout.'}
        </p>

        {open && (
          <>
            <canvas ref={miniRef} className={styles.mini} />
            <div className={styles.chips}>
              {mine.map((u) => (
                <span key={u.id} className={`${styles.chip} ${styles.chipMe}`}>
                  {num[u.id]} · {zoneOf(layout, u)?.label} · {tableType(layout, u.type).note}
                </span>
              ))}
              {vendor?.contact ? <span className={styles.chip}>{vendor.contact}</span> : null}
            </div>
          </>
        )}

        <div className={styles.cardActions}>
          <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={() => setView('mine')}>
            Locate my stall
          </button>
          <button type="button" className={styles.btn} onClick={() => setView('eye')}>Eye level</button>
        </div>
        {compact && (
          <button type="button" className={`${styles.btn} ${styles.ghost} ${styles.wide}`} onClick={() => setOpen((o) => !o)}>
            {open ? 'Hide stall details' : 'Show stall details'}
          </button>
        )}
      </div>

      {!compact && (
        <div className={styles.viewTools}>
          <div className={styles.seg} role="group" aria-label="Camera">
            {(['mine', 'all', 'court', 'hall', 'top', 'eye'] as CameraView[]).map((k) => (
              <button
                key={k}
                type="button"
                className={view === k ? styles.on : ''}
                aria-pressed={view === k}
                onClick={() => setView(k)}
              >
                {k === 'mine' ? 'My stall' : k === 'all' ? 'All' : k === 'court' ? 'Courtyard' : k === 'hall' ? 'Hallway' : k === 'top' ? 'Top' : 'Eye'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
