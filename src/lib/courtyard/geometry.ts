import { COLUMN, SNAP, TABLE_TYPES } from './constants';
import type {
  Issues, Layout, Rect, Stats, TableType, TableTypeKey, Unit, Zone, ZoneId,
} from './types';

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const snap = (v: number) => Math.round(v / SNAP) * SNAP;
export const uid = () => Math.random().toString(36).slice(2, 8);

const fmt = (n: number) => n.toFixed(2);
const short = (n: number) => String(+n.toFixed(2));

/**
 * A table type with this layout's size applied. Stall names carry their size
 * ("Stall 3×2"), so they follow the edited dimensions.
 */
export function tableType(l: Layout, key: TableTypeKey): TableType {
  const base = TABLE_TYPES[key];
  const s = l.sizes?.[key] ?? base;
  const stall = base.kind === 'stall';
  return {
    ...base,
    w: s.w,
    d: s.d,
    label: stall ? `Stall ${short(s.w)}×${short(s.d)}` : base.label,
    note: `${fmt(s.w)} × ${fmt(s.d)} m${stall ? ' canopy' : ''}`,
  };
}

/**
 * The two places a stall can stand. The hallway runs off one short end of the
 * courtyard, centred on it; its far end is the main entrance.
 */
export function zones(l: Layout): Zone[] {
  const hz = (l.court.d - l.hall.w) / 2;
  return [
    {
      id: 'court', prefix: 'C', label: 'Open courtyard',
      x1: 0, z1: 0, x2: l.court.w, z2: l.court.d,
    },
    {
      id: 'hall', prefix: 'H', label: 'Hallway',
      x1: l.court.w, z1: hz, x2: l.court.w + l.hall.l, z2: hz + l.hall.w,
    },
  ];
}

export const zoneArea = (z: Zone) => (z.x2 - z.x1) * (z.z2 - z.z1);

export function unionBox(l: Layout): Rect {
  const zs = zones(l);
  const x2 = Math.max(...zs.map((z) => z.x2));
  const z2 = Math.max(...zs.map((z) => z.z2));
  return { x1: 0, z1: 0, x2, z2, w: x2, d: z2 };
}

/** Footprint of a table, accounting for 90-degree rotations. */
export function dims(l: Layout, u: Unit): { w: number; d: number } {
  const t = tableType(l, u.type);
  return u.rot === 90 || u.rot === 270 ? { w: t.d, d: t.w } : { w: t.w, d: t.d };
}

export function unitRect(l: Layout, u: Unit): Rect {
  const { w, d } = dims(l, u);
  return { x1: u.x - w / 2, x2: u.x + w / 2, z1: u.z - d / 2, z2: u.z + d / 2, w, d };
}

export function overlaps(l: Layout, a: Unit, b: Unit): boolean {
  const A = unitRect(l, a);
  const B = unitRect(l, b);
  return A.x1 < B.x2 - 1e-6 && A.x2 > B.x1 + 1e-6 && A.z1 < B.z2 - 1e-6 && A.z2 > B.z1 + 1e-6;
}

export function zoneAt(l: Layout, x: number, z: number): Zone | null {
  return zones(l).find(
    (q) => x >= q.x1 - 1e-6 && x <= q.x2 + 1e-6 && z >= q.z1 - 1e-6 && z <= q.z2 + 1e-6,
  ) ?? null;
}

export function nearestZone(l: Layout, x: number, z: number): Zone {
  let best = zones(l)[0];
  let bd = Infinity;
  for (const q of zones(l)) {
    const dx = Math.max(q.x1 - x, 0, x - q.x2);
    const dz = Math.max(q.z1 - z, 0, z - q.z2);
    const d = dx * dx + dz * dz;
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

export function zoneOf(l: Layout, u: Unit): Zone | null {
  return zoneAt(l, u.x, u.z) ?? nearestZone(l, u.x, u.z);
}

/** A table must sit wholly inside one zone; straddling the junction is not a real position. */
export function inBounds(l: Layout, u: Unit): boolean {
  const R = unitRect(l, u);
  return zones(l).some(
    (q) => R.x1 >= q.x1 - 1e-6 && R.x2 <= q.x2 + 1e-6 && R.z1 >= q.z1 - 1e-6 && R.z2 <= q.z2 + 1e-6,
  );
}

export const fitsZone = (l: Layout, u: Unit, q: Zone) => {
  const { w, d } = dims(l, u);
  return q.x2 - q.x1 >= w - 1e-6 && q.z2 - q.z1 >= d - 1e-6;
};

function clampIntoZone(l: Layout, u: Unit, q: Zone): Unit {
  const { w, d } = dims(l, u);
  return {
    ...u,
    x: clamp(u.x, q.x1 + w / 2, Math.max(q.x1 + w / 2, q.x2 - w / 2)),
    z: clamp(u.z, q.z1 + d / 2, Math.max(q.z1 + d / 2, q.z2 - d / 2)),
  };
}

/** Returns a copy of `u` moved to the nearest legal position. */
export function clampInside(l: Layout, u: Unit): Unit {
  if (inBounds(l, u)) return u;

  const here = zoneAt(l, u.x, u.z);
  if (here) {
    const t = clampIntoZone(l, u, here);
    if (inBounds(l, t)) return t;
  }
  // otherwise put it in whichever zone can actually hold it
  const able = zones(l).filter((q) => fitsZone(l, u, q));
  const pool = able.length ? able : zones(l);
  let best = pool[0];
  let bd = Infinity;
  for (const q of pool) {
    const cx = (q.x1 + q.x2) / 2;
    const cz = (q.z1 + q.z2) / 2;
    const dd = (cx - u.x) ** 2 + (cz - u.z) ** 2;
    if (dd < bd) { bd = dd; best = q; }
  }
  return clampIntoZone(l, u, best);
}

/**
 * Stall numbers carry their zone (C01.. in the courtyard, H01.. down the hallway),
 * banded across then along so they read in walking order.
 */
export function numbering(l: Layout): Record<string, string> {
  const map: Record<string, string> = {};
  for (const q of zones(l)) {
    l.units
      .filter((u) => zoneOf(l, u)?.id === q.id)
      .sort(
        (a, b) =>
          Math.round(a.z / 2.5) - Math.round(b.z / 2.5) || a.x - b.x || a.z - b.z,
      )
      .forEach((u, i) => { map[u.id] = q.prefix + String(i + 1).padStart(2, '0'); });
  }
  for (const u of l.units) if (!map[u.id]) map[u.id] = 'X';
  return map;
}

export function issues(l: Layout): Issues {
  const bad = new Set<string>();
  let ov = 0;
  let oob = 0;
  for (let i = 0; i < l.units.length; i++) {
    if (!inBounds(l, l.units[i])) { bad.add(l.units[i].id); oob++; }
    for (let j = i + 1; j < l.units.length; j++) {
      if (overlaps(l, l.units[i], l.units[j])) {
        bad.add(l.units[i].id);
        bad.add(l.units[j].id);
        ov++;
      }
    }
  }
  return { badIds: [...bad], overlaps: ov, outOfBounds: oob };
}

export function stats(l: Layout): Stats {
  const perZone = { court: 0, hall: 0 } as Record<ZoneId, number>;
  for (const u of l.units) {
    const q = zoneOf(l, u);
    if (q) perZone[q.id]++;
  }
  const footprint = l.units.reduce((s, u) => {
    const R = unitRect(l, u);
    return s + R.w * R.d;
  }, 0);
  const total = zones(l).reduce((s, q) => s + zoneArea(q), 0);
  return {
    total: l.units.length,
    perZone,
    assigned: l.units.filter((u) => u.vendor !== null).length,
    footprint,
    circulation: total - footprint,
  };
}

export function entryPos(l: Layout) {
  if (l.entry === 'W') {
    return { x: 0, z: l.court.d / 2, dx: 1, dz: 0, half: Math.min(2.6, l.court.d / 3) };
  }
  return { x: l.court.w + l.hall.l, z: l.court.d / 2, dx: -1, dz: 0, half: l.hall.w / 2 };
}

/** Courtyard structural grid, 4 bays by 2, per the ~6.3 m column spacing on the plan. */
export function columnGrid(l: Layout) {
  const out: { x: number; z: number }[] = [];
  const nx = 4;
  const nz = 2;
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      out.push({ x: (i * l.court.w) / nx, z: (j * l.court.d) / nz });
    }
  }
  return out;
}

export const COLUMN_SIZE = COLUMN;

/**
 * Fill one zone with a grid of one table size, leaving an aisle between rows.
 * Tables in the other zone are left alone. Vendor assignments are carried over
 * positionally so a re-fill does not orphan everyone.
 */
export function autoArrange(l: Layout, zoneId: ZoneId, typeKey: TableTypeKey): Unit[] {
  const q = zones(l).find((z) => z.id === zoneId) ?? zones(l)[0];
  const t = tableType(l, typeKey);
  const gap = 1.2;
  const aisle = zoneId === 'hall' ? 1.4 : 2.6;
  const edge = zoneId === 'hall' ? 0.2 : 0.8; // corridor tables hug the shopfronts

  const zw = q.x2 - q.x1;
  const zd = q.z2 - q.z1;
  if (zw < t.w + 0.4 || zd < t.d + 0.4) return l.units;

  const keep = l.units.filter((u) => zoneOf(l, u)?.id !== q.id);
  const reuse = l.units.filter((u) => zoneOf(l, u)?.id === q.id).map((u) => u.vendor);

  const colW = t.w + gap;
  const rowD = t.d + aisle;
  const nCols = Math.max(1, Math.floor((zw - edge + gap) / colW));
  const nRows = Math.max(1, Math.floor((zd - edge + aisle) / rowD));
  const totalW = nCols * colW - gap;
  const totalD = nRows * rowD - aisle;
  const x0 = q.x1 + (zw - totalW) / 2 + t.w / 2;
  const z0 = q.z1 + (zd - totalD) / 2 + t.d / 2;

  const made: Unit[] = [];
  for (let r = 0; r < nRows; r++) {
    for (let c = 0; c < nCols; c++) {
      const u: Unit = {
        id: uid(),
        type: typeKey,
        x: snap(x0 + c * colW),
        z: snap(z0 + r * rowD),
        rot: 0,
        vendor: reuse[made.length] ?? null,
      };
      made.push(clampInside(l, u));
    }
  }
  return [...keep, ...made];
}

/** Tables belonging to one vendor, in stall-number order. */
export function unitsOfVendor(l: Layout, vendor: number): Unit[] {
  const num = numbering(l);
  return l.units
    .filter((u) => u.vendor === vendor)
    .sort((a, b) => (num[a.id] < num[b.id] ? -1 : 1));
}

/** Bounding box of a set of tables, padded and clipped to their zone. */
export function unitsBox(l: Layout, units: Unit[], pad = 2.4): Rect | null {
  if (!units.length) return null;
  let x1 = Infinity; let x2 = -Infinity; let z1 = Infinity; let z2 = -Infinity;
  for (const u of units) {
    const R = unitRect(l, u);
    x1 = Math.min(x1, R.x1); x2 = Math.max(x2, R.x2);
    z1 = Math.min(z1, R.z1); z2 = Math.max(z2, R.z2);
  }
  const q = zoneOf(l, units[0]) ?? zones(l)[0];
  x1 = Math.max(q.x1, x1 - pad); x2 = Math.min(q.x2, x2 + pad);
  z1 = Math.max(q.z1, z1 - pad); z2 = Math.min(q.z2, z2 + pad);
  return { x1, z1, x2, z2, w: x2 - x1, d: z2 - z1 };
}

/** Mix a hex colour toward white (amt > 0) or black (amt < 0). */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const t = amt > 0 ? 255 : 0;
  const k = Math.abs(amt);
  const r = Math.round(((n >> 16) & 255) + (t - ((n >> 16) & 255)) * k);
  const g = Math.round(((n >> 8) & 255) + (t - ((n >> 8) & 255)) * k);
  const b = Math.round((n & 255) + (t - (n & 255)) * k);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function hexA(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
