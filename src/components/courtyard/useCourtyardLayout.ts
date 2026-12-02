'use client';

import { useCallback, useMemo, useReducer } from 'react';
import { SIZE_MAX, SIZE_MIN, VENDOR_PALETTE, emptyLayout } from '@/lib/courtyard/constants';
import {
  autoArrange, clamp, clampInside, issues, numbering, snap, stats, tableType, uid,
} from '@/lib/courtyard/geometry';
import type {
  EntrySide, Layout, Rotation, TableTypeKey, Unit, Vendor, ZoneId,
} from '@/lib/courtyard/types';

export type LayoutAction =
  | { kind: 'load'; layout: Layout }
  | { kind: 'add'; type: TableTypeKey; x: number; z: number; vendor: number | null }
  | { kind: 'move'; id: string; x: number; z: number }
  | { kind: 'rotate'; id: string }
  | { kind: 'retype'; id: string; type: TableTypeKey }
  | { kind: 'duplicate'; id: string }
  | { kind: 'remove'; id: string }
  | { kind: 'assign'; id: string; vendor: number | null }
  | { kind: 'addVendor'; name: string }
  | { kind: 'updateVendor'; index: number; patch: Partial<Vendor> }
  | { kind: 'removeVendor'; index: number }
  | { kind: 'setCourt'; w?: number; d?: number }
  | { kind: 'setHall'; l?: number; w?: number }
  | { kind: 'setEntry'; entry: EntrySide }
  | { kind: 'setSize'; type: TableTypeKey; w?: number; d?: number }
  | { kind: 'resetSizes' }
  | { kind: 'fill'; zone: ZoneId; type: TableTypeKey }
  | { kind: 'clear' };

const withUnit = (l: Layout, id: string, fn: (u: Unit) => Unit): Layout => ({
  ...l,
  units: l.units.map((u) => (u.id === id ? clampInside(l, fn(u)) : u)),
});

/** Re-seat every table after the geometry changes under it. */
const reseat = (l: Layout): Layout => ({
  ...l,
  units: l.units.map((u) => clampInside(l, u)),
});

export function layoutReducer(l: Layout, a: LayoutAction): Layout {
  switch (a.kind) {
    case 'load':
      return a.layout;

    case 'add': {
      const u: Unit = {
        id: uid(), type: a.type, x: snap(a.x), z: snap(a.z), rot: 0, vendor: a.vendor,
      };
      return { ...l, units: [...l.units, clampInside(l, u)] };
    }

    case 'move':
      return withUnit(l, a.id, (u) => ({ ...u, x: snap(a.x), z: snap(a.z) }));

    case 'rotate':
      return withUnit(l, a.id, (u) => ({ ...u, rot: ((u.rot + 90) % 360) as Rotation }));

    case 'retype':
      return withUnit(l, a.id, (u) => ({ ...u, type: a.type }));

    case 'duplicate': {
      const src = l.units.find((u) => u.id === a.id);
      if (!src) return l;
      const t = tableType(l, src.type);
      const copy: Unit = { ...src, id: uid(), x: snap(src.x + t.w + 0.6) };
      return { ...l, units: [...l.units, clampInside(l, copy)] };
    }

    case 'remove':
      return { ...l, units: l.units.filter((u) => u.id !== a.id) };

    case 'assign':
      return { ...l, units: l.units.map((u) => (u.id === a.id ? { ...u, vendor: a.vendor } : u)) };

    case 'addVendor':
      return {
        ...l,
        vendors: [
          ...l.vendors,
          { name: a.name, color: VENDOR_PALETTE[l.vendors.length % VENDOR_PALETTE.length], contact: '' },
        ],
      };

    case 'updateVendor':
      return {
        ...l,
        vendors: l.vendors.map((v, i) => (i === a.index ? { ...v, ...a.patch } : v)),
      };

    case 'removeVendor':
      // tables of the removed vendor become unassigned; higher indices shift down
      return {
        ...l,
        vendors: l.vendors.filter((_, i) => i !== a.index),
        units: l.units.map((u) => ({
          ...u,
          vendor:
            u.vendor === null ? null
              : u.vendor === a.index ? null
                : u.vendor > a.index ? u.vendor - 1 : u.vendor,
        })),
      };

    case 'setCourt':
      return reseat({
        ...l,
        court: { w: a.w ?? l.court.w, d: a.d ?? l.court.d },
      });

    case 'setHall':
      return reseat({
        ...l,
        hall: { l: a.l ?? l.hall.l, w: a.w ?? l.hall.w },
      });

    case 'setEntry':
      return { ...l, entry: a.entry };

    case 'setSize': {
      const cur = l.sizes[a.type];
      const fix = (v: number | undefined, old: number) =>
        v === undefined || !Number.isFinite(v) ? old : clamp(v, SIZE_MIN, SIZE_MAX);
      // every table of this type changes size, so re-seat them inside their zone
      return reseat({
        ...l,
        sizes: { ...l.sizes, [a.type]: { w: fix(a.w, cur.w), d: fix(a.d, cur.d) } },
      });
    }

    case 'resetSizes':
      return reseat({ ...l, sizes: emptyLayout().sizes });

    case 'fill':
      return { ...l, units: autoArrange(l, a.zone, a.type) };

    case 'clear':
      return { ...l, units: [] };

    default:
      return l;
  }
}

export function useCourtyardLayout(initial?: Layout) {
  const [layout, dispatch] = useReducer(layoutReducer, initial ?? emptyLayout());

  const derived = useMemo(
    () => ({
      numbers: numbering(layout),
      problems: issues(layout),
      counts: stats(layout),
    }),
    [layout],
  );

  const act = useCallback((a: LayoutAction) => dispatch(a), []);

  return { layout, dispatch: act, ...derived };
}
