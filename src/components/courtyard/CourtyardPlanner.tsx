'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import PlanCanvas from './PlanCanvas';
import Scene3D, { type CameraView } from './Scene3D';
import { useCourtyardLayout } from './useCourtyardLayout';
import { SIZE_MAX, SIZE_MIN, TABLE_TYPE_KEYS, defaultSizes } from '@/lib/courtyard/constants';
import { layoutToJSON } from '@/lib/courtyard/codec';
import { tableType, unitRect, zoneArea, zones } from '@/lib/courtyard/geometry';
import type { Layout, TableTypeKey } from '@/lib/courtyard/types';
import styles from './courtyard.module.css';

type Pane = 'plan' | 'split' | 'view';

export interface CourtyardPlannerProps {
  initialLayout: Layout;
  /** persist the layout; resolve false to show a failure */
  onSave?: (layout: Layout) => Promise<boolean>;
  /** build the link a vendor opens, e.g. `${origin}/stall/${token}` */
  vendorLinkFor?: (vendorIndex: number) => string;
}

export default function CourtyardPlanner({
  initialLayout, onSave, vendorLinkFor,
}: CourtyardPlannerProps) {
  const { layout, dispatch, numbers, problems, counts } = useCourtyardLayout(initialLayout);
  const [pane, setPane] = useState<Pane>('split');
  const [view, setView] = useState<CameraView>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingType, setPendingType] = useState<TableTypeKey | null>(null);
  const [selVendor, setSelVendor] = useState<number | null>(null);
  const [newVendor, setNewVendor] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [link, setLink] = useState<string | null>(null);

  const selected = useMemo(
    () => layout.units.find((u) => u.id === selectedId) ?? null,
    [layout.units, selectedId],
  );

  // keyboard: R rotates, Delete removes, Escape clears the pending size
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && /input|select|textarea/i.test(el.tagName)) return;
      if (e.key === 'r' || e.key === 'R') { if (selectedId) dispatch({ kind: 'rotate', id: selectedId }); }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedId) { e.preventDefault(); dispatch({ kind: 'remove', id: selectedId }); setSelectedId(null); }
      }
      if (e.key === 'Escape') { setPendingType(null); setSelectedId(null); setLink(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch, selectedId]);

  const save = useCallback(async () => {
    if (!onSave) return;
    setSaveState('saving');
    const ok = await onSave(layout).catch(() => false);
    setSaveState(ok ? 'saved' : 'error');
    window.setTimeout(() => setSaveState('idle'), 2600);
  }, [layout, onSave]);

  const copyJSON = useCallback(async () => {
    const text = JSON.stringify(layoutToJSON(layout), null, 2);
    try { await navigator.clipboard.writeText(text); } catch { setLink(text); }
  }, [layout]);

  const vendorCounts = useMemo(() => {
    const c: Record<number, number> = {};
    for (const u of layout.units) if (u.vendor !== null) c[u.vendor] = (c[u.vendor] ?? 0) + 1;
    return c;
  }, [layout.units]);

  const zoneInfo = zones(layout);

  return (
    <div className={styles.app}>
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <b>Sallyan House Courtyard</b>
          <span>
            Courtyard {layout.court.w.toFixed(2)} × {layout.court.d.toFixed(2)} m · Hallway{' '}
            {layout.hall.l.toFixed(2)} × {layout.hall.w.toFixed(2)} m ·{' '}
            {zoneInfo.reduce((s, q) => s + zoneArea(q), 0).toFixed(0)} m² · Ground floor
          </span>
        </div>
        <div className={styles.seg} role="group" aria-label="Layout">
          {(['plan', 'split', 'view'] as Pane[]).map((p) => (
            <button key={p} type="button" className={pane === p ? styles.on : ''} aria-pressed={pane === p} onClick={() => setPane(p)}>
              {p === 'plan' ? 'Plan' : p === 'split' ? 'Split' : '3D'}
            </button>
          ))}
        </div>
        <div className={styles.spacer} />
        {onSave && (
          <button type="button" className={`${styles.btn} ${styles.primary}`} onClick={save} disabled={saveState === 'saving'}>
            {saveState === 'saving' ? 'Saving…'
              : saveState === 'saved' ? 'Saved'
                : saveState === 'error' ? 'Save failed' : 'Save layout'}
          </button>
        )}
      </header>

      <div className={styles.main}>
        <div className={styles.stage}>
          {pane !== 'view' && (
            <div className={styles.planPane}>
              <PlanCanvas
                layout={layout}
                selectedId={selectedId}
                pendingType={pendingType}
                onSelect={setSelectedId}
                onPlace={(x, z) => dispatch({ kind: 'add', type: pendingType!, x, z, vendor: selVendor })}
                onMove={(id, x, z) => dispatch({ kind: 'move', id, x, z })}
                className={styles.fill}
              />
              <div className={styles.paneTag}>Plan</div>
              <div className={styles.hint}>
                Choose a size, then click to place · Drag to move · R to rotate · ⌫ to delete
              </div>
            </div>
          )}
          {pane !== 'plan' && (
            <div className={styles.viewPane}>
              <Scene3D
                layout={layout}
                selectedId={selectedId}
                onSelect={setSelectedId}
                view={view}
                className={styles.fill}
              />
              <div className={styles.paneTag}>3D</div>
              <div className={styles.viewTools}>
                <div className={styles.seg} role="group" aria-label="Camera">
                  {(['all', 'court', 'hall', 'top', 'eye'] as CameraView[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={view === k ? styles.on : ''}
                      aria-pressed={view === k}
                      onClick={() => setView(k)}
                    >
                      {k === 'all' ? 'All' : k === 'court' ? 'Courtyard' : k === 'hall' ? 'Hallway' : k === 'top' ? 'Top' : 'Eye'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className={styles.panel}>
          <section className={styles.sec}>
            <h3>Table sizes</h3>
            <div className={styles.palette}>
              {TABLE_TYPE_KEYS.map((k) => {
                const t = tableType(layout, k);
                const n = layout.units.filter((u) => u.type === k).length;
                return (
                  <div key={k} className={`${styles.pal} ${pendingType === k ? styles.on : ''}`}>
                    <button
                      type="button"
                      className={styles.palPick}
                      onClick={() => setPendingType((p) => (p === k ? null : k))}
                      title="Click, then click the plan to place one"
                    >
                      <b>{t.label}</b>
                      <span>{n} placed{t.kind === 'stall' ? ' · canopy' : ''}</span>
                    </button>
                    <div className={styles.sizeRow}>
                      <NumField
                        value={t.w}
                        min={SIZE_MIN}
                        max={SIZE_MAX}
                        label={`${t.label} width in metres`}
                        onCommit={(w) => dispatch({ kind: 'setSize', type: k, w })}
                      />
                      <span>×</span>
                      <NumField
                        value={t.d}
                        min={SIZE_MIN}
                        max={SIZE_MAX}
                        label={`${t.label} depth in metres`}
                        onCommit={(d) => dispatch({ kind: 'setSize', type: k, d })}
                      />
                      <span>m</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <p className={styles.empty}>
              Width × depth in metres. Changing a size resizes every table of that type,
              in the plan, the 3D view and vendor links.
            </p>
            {TABLE_TYPE_KEYS.some((k) => {
              const d = defaultSizes()[k];
              return layout.sizes[k].w !== d.w || layout.sizes[k].d !== d.d;
            }) && (
              <div className={styles.row}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.sm}`}
                  onClick={() => dispatch({ kind: 'resetSizes' })}
                >
                  Reset sizes to defaults
                </button>
              </div>
            )}
          </section>

          <section className={styles.sec}>
            <h3>Selected table</h3>
            {!selected ? (
              <p className={styles.empty}>Nothing selected. Click a table in the plan or the 3D view.</p>
            ) : (
              <>
                <div className={styles.row}>
                  <span className={styles.lbl}>Stall no.</span>
                  <b>{numbers[selected.id]}</b>
                </div>
                <div className={styles.row}>
                  <span className={styles.lbl}>Size</span>
                  <select
                    value={selected.type}
                    onChange={(e) => dispatch({ kind: 'retype', id: selected.id, type: e.target.value as TableTypeKey })}
                  >
                    {TABLE_TYPE_KEYS.map((k) => (
                      <option key={k} value={k}>{tableType(layout, k).label} — {tableType(layout, k).note}</option>
                    ))}
                  </select>
                </div>
                <div className={styles.row}>
                  <span className={styles.lbl}>Vendor</span>
                  <select
                    value={selected.vendor ?? -1}
                    onChange={(e) => {
                      const i = Number(e.target.value);
                      dispatch({ kind: 'assign', id: selected.id, vendor: i < 0 ? null : i });
                    }}
                  >
                    <option value={-1}>— unassigned —</option>
                    {layout.vendors.map((v, i) => <option key={v.name + i} value={i}>{v.name}</option>)}
                  </select>
                </div>
                <div className={styles.row}>
                  <span className={styles.lbl}>Footprint</span>
                  <b>
                    {(() => { const R = unitRect(layout, selected); return (R.w * R.d).toFixed(2); })()} m²
                    {selected.rot ? ` · rot ${selected.rot}°` : ''}
                  </b>
                </div>
                <div className={styles.row}>
                  <button type="button" className={`${styles.btn} ${styles.sm}`} onClick={() => dispatch({ kind: 'rotate', id: selected.id })}>Rotate 90°</button>
                  <button type="button" className={`${styles.btn} ${styles.sm}`} onClick={() => dispatch({ kind: 'duplicate', id: selected.id })}>Duplicate</button>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.sm} ${styles.danger}`}
                    onClick={() => { dispatch({ kind: 'remove', id: selected.id }); setSelectedId(null); }}
                  >
                    Delete
                  </button>
                </div>
              </>
            )}
          </section>

          <section className={styles.sec}>
            <h3>Vendors</h3>
            {layout.vendors.length === 0 ? (
              <p className={styles.empty}>No vendors yet. Add one, then place tables — new tables go to the selected vendor.</p>
            ) : (
              layout.vendors.map((v, i) => (
                <button
                  key={v.name + i}
                  type="button"
                  className={`${styles.vendor} ${selVendor === i ? styles.on : ''}`}
                  onClick={() => setSelVendor((s) => (s === i ? null : i))}
                >
                  <span className={styles.swatch} style={{ background: v.color }} />
                  <span className={styles.nm}>{v.name}</span>
                  <span className={styles.ct}>{vendorCounts[i] ?? 0} tables</span>
                </button>
              ))
            )}
            <div className={styles.row}>
              <input
                type="text"
                placeholder="Vendor name"
                value={newVendor}
                onChange={(e) => setNewVendor(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newVendor.trim()) {
                    dispatch({ kind: 'addVendor', name: newVendor.trim() });
                    setSelVendor(layout.vendors.length);
                    setNewVendor('');
                  }
                }}
              />
              <button
                type="button"
                className={styles.btn}
                onClick={() => {
                  if (!newVendor.trim()) return;
                  dispatch({ kind: 'addVendor', name: newVendor.trim() });
                  setSelVendor(layout.vendors.length);
                  setNewVendor('');
                }}
              >
                Add
              </button>
            </div>
            {selVendor !== null && layout.vendors[selVendor] && (
              <>
                <div className={styles.row}>
                  <input
                    type="color"
                    value={layout.vendors[selVendor].color}
                    onChange={(e) => dispatch({ kind: 'updateVendor', index: selVendor, patch: { color: e.target.value } })}
                  />
                  <input
                    type="text"
                    placeholder="Phone / contact"
                    value={layout.vendors[selVendor].contact ?? ''}
                    onChange={(e) => dispatch({ kind: 'updateVendor', index: selVendor, patch: { contact: e.target.value } })}
                  />
                </div>
                <div className={styles.row}>
                  {vendorLinkFor && (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.sm} ${styles.primary}`}
                      onClick={() => setLink(vendorLinkFor(selVendor))}
                    >
                      Vendor link
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.sm} ${styles.danger}`}
                    onClick={() => { dispatch({ kind: 'removeVendor', index: selVendor }); setSelVendor(null); }}
                  >
                    Remove
                  </button>
                </div>
              </>
            )}
          </section>

          <section className={styles.sec}>
            <h3>Spaces</h3>
            <div className={styles.row}>
              <span className={styles.lbl}>Courtyard</span>
              <NumField value={layout.court.w} onCommit={(w) => dispatch({ kind: 'setCourt', w })} />
              <span className={styles.times}>×</span>
              <NumField value={layout.court.d} onCommit={(d) => dispatch({ kind: 'setCourt', d })} />
            </div>
            <div className={styles.row}>
              <span className={styles.lbl}>Hallway</span>
              <NumField value={layout.hall.l} onCommit={(l) => dispatch({ kind: 'setHall', l })} />
              <span className={styles.times}>×</span>
              <NumField value={layout.hall.w} onCommit={(w) => dispatch({ kind: 'setHall', w })} />
            </div>
            <p className={styles.empty}>
              Courtyard is off the drawing. The hallway width is an estimate — correct it and
              the plan, the 3D and every link update together.
            </p>
            <div className={styles.row}>
              <span className={styles.lbl}>Entrance</span>
              <select
                value={layout.entry}
                onChange={(e) => dispatch({ kind: 'setEntry', entry: e.target.value as Layout['entry'] })}
              >
                <option value="H">Far end of hallway</option>
                <option value="W">Far end of courtyard</option>
              </select>
            </div>

            <div className={styles.stats}>
              <div className={styles.stat}><span>Courtyard tables</span><b>{counts.perZone.court}</b></div>
              <div className={styles.stat}><span>Hallway tables</span><b>{counts.perZone.hall}</b></div>
              <div className={styles.stat}><span>Assigned to vendors</span><b>{counts.assigned} / {counts.total}</b></div>
              <div className={styles.stat}><span>Footprint used</span><b>{counts.footprint.toFixed(1)} m²</b></div>
              <div className={styles.stat}><span>Circulation left</span><b>{counts.circulation.toFixed(1)} m²</b></div>
            </div>

            {problems.overlaps || problems.outOfBounds ? (
              <p className={`${styles.alert} ${styles.bad}`}>
                <b>{problems.overlaps} overlap{problems.overlaps === 1 ? '' : 's'}</b>
                {problems.outOfBounds ? ` · ${problems.outOfBounds} outside the plan` : ''} — shown in red.
              </p>
            ) : layout.units.length ? (
              <p className={`${styles.alert} ${styles.ok}`}>Layout is clear — no overlaps, everything inside.</p>
            ) : null}
          </section>

          <section className={styles.sec}>
            <h3>Layout</h3>
            <div className={styles.row}>
              <button type="button" className={`${styles.btn} ${styles.sm}`} onClick={() => dispatch({ kind: 'fill', zone: 'court', type: pendingType ?? 's2' })}>Fill courtyard</button>
              <button type="button" className={`${styles.btn} ${styles.sm}`} onClick={() => dispatch({ kind: 'fill', zone: 'hall', type: pendingType ?? 't2' })}>Fill hallway</button>
            </div>
            <div className={styles.row}>
              <button type="button" className={`${styles.btn} ${styles.sm}`} onClick={copyJSON}>Copy JSON</button>
              <button
                type="button"
                className={`${styles.btn} ${styles.sm} ${styles.danger}`}
                onClick={() => { dispatch({ kind: 'clear' }); setSelectedId(null); }}
              >
                Clear all
              </button>
            </div>
          </section>
        </aside>
      </div>

      {link !== null && (
        <div className={styles.linkBox}>
          <h4>Share</h4>
          <textarea readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <div className={styles.row}>
            <button
              type="button"
              className={`${styles.btn} ${styles.primary}`}
              onClick={() => { navigator.clipboard?.writeText(link).catch(() => {}); }}
            >
              Copy
            </button>
            <button type="button" className={styles.btn} onClick={() => setLink(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Text input that only commits a sane number, so typing does not thrash the layout. */
function NumField({
  value, onCommit, min = 1, max = 200, label,
}: { value: number; onCommit: (v: number) => void; min?: number; max?: number; label?: string }) {
  const [text, setText] = useState(value.toFixed(3).replace(/0+$/, '').replace(/\.$/, ''));
  useEffect(() => { setText(String(+value.toFixed(3))); }, [value]);
  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={label}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = parseFloat(text.replace(',', '.'));
        if (Number.isFinite(v) && v >= min && v <= max) onCommit(v);
        else setText(String(+value.toFixed(3)));
      }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
    />
  );
}
