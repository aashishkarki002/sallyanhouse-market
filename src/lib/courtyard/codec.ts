import { DEFAULT_COURT, DEFAULT_HALL, TABLE_TYPE_KEYS, normalizeSizes } from './constants';
import { dims, numbering, uid, zoneArea, zoneOf, zones } from './geometry';
import type { EntrySide, Layout, Rotation, TableTypeKey, Unit } from './types';

/**
 * Compact encoding of a whole layout, used for self-contained share links.
 *
 * With a database behind the app you normally do not need this: a vendor link is
 * just /stall/<token>. It is kept because it lets a layout be shared with no
 * backend at all, and because it is handy for seeding and for tests.
 */

const b64e = (s: string) =>
  Buffer.from(s, 'utf8').toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const b64d = (s: string) =>
  Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');

/** Browser-safe variants; Buffer is not available in the browser bundle. */
const enc = (s: string) =>
  typeof window === 'undefined'
    ? b64e(s)
    : btoa(String.fromCharCode(...new TextEncoder().encode(s)))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const dec = (s: string) => {
  if (typeof window === 'undefined') return b64d(s);
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

interface Packed {
  e: EntrySide;
  c: [number, number];
  h: [number, number];
  /** table sizes in mm, in TABLE_TYPE_KEYS order; absent in older links */
  s?: [number, number][];
  n: [string, string, string][];
  u: [number, number, number, number, number][];
}

export function packLayout(l: Layout): string {
  const payload: Packed = {
    e: l.entry,
    c: [Math.round(l.court.w * 1000), Math.round(l.court.d * 1000)],
    h: [Math.round(l.hall.l * 1000), Math.round(l.hall.w * 1000)],
    s: TABLE_TYPE_KEYS.map((k) => [Math.round(l.sizes[k].w * 1000), Math.round(l.sizes[k].d * 1000)]),
    n: l.vendors.map((v) => [v.name, v.color, v.contact ?? '']),
    u: l.units.map((u) => [
      TABLE_TYPE_KEYS.indexOf(u.type),
      Math.round(u.x * 100),
      Math.round(u.z * 100),
      (u.rot || 0) / 90,
      u.vendor ?? -1,
    ]),
  };
  return enc(JSON.stringify(payload));
}

export function unpackLayout(str: string): Layout {
  const o = JSON.parse(dec(str)) as Partial<Packed>;
  return {
    entry: o.e === 'W' ? 'W' : 'H',
    court: o.c ? { w: o.c[0] / 1000, d: o.c[1] / 1000 } : { ...DEFAULT_COURT },
    hall: o.h ? { l: o.h[0] / 1000, w: o.h[1] / 1000 } : { ...DEFAULT_HALL },
    sizes: normalizeSizes(
      o.s ? Object.fromEntries(TABLE_TYPE_KEYS.map((k, i) => [k, o.s![i] ? { w: o.s![i][0] / 1000, d: o.s![i][1] / 1000 } : {}])) : null,
    ),
    vendors: (o.n ?? []).map((a) => ({ name: a[0], color: a[1], contact: a[2] || '' })),
    units: (o.u ?? []).map<Unit>((a) => ({
      id: uid(),
      type: (TABLE_TYPE_KEYS[a[0]] ?? 't2') as TableTypeKey,
      x: a[1] / 100,
      z: a[2] / 100,
      rot: (((a[3] || 0) * 90) % 360) as Rotation,
      vendor: a[4] < 0 ? null : a[4],
    })),
  };
}

/*
 * Some hosts only pass a URL fragment made of letters, digits and hyphens, so the
 * payload is escaped into that alphabet: '-' becomes '-0', '_' becomes '-1'.
 */
export const escapeHash = (b: string) => b.replace(/-/g, '-0').replace(/_/g, '-1');
export const unescapeHash = (s: string) =>
  s.replace(/-([01])/g, (_m, d: string) => (d === '0' ? '-' : '_'));

export function layoutHash(l: Layout, vendor: number | null): string {
  return `c${vendor === null ? 'x' : vendor}-${escapeHash(packLayout(l))}`;
}

export function parseLayoutHash(
  hash: string,
): { layout: Layout; focus: number | null } | null {
  const h = hash.replace(/^#/, '');
  if (!h) return null;
  const m = /^c(x|\d+)-(.+)$/.exec(h);
  if (!m) return null;
  try {
    return {
      layout: unpackLayout(unescapeHash(m[2])),
      focus: m[1] === 'x' ? null : Number(m[1]),
    };
  } catch {
    return null;
  }
}

/** Flat, readable export: the shape to hand to another system or a spreadsheet. */
export function layoutToJSON(l: Layout) {
  const num = numbering(l);
  return {
    project: 'Sallyan House — courtyard and hallway stall layout',
    spaces: zones(l).map((q) => ({
      id: q.id,
      label: q.label,
      x1_m: +q.x1.toFixed(3),
      z1_m: +q.z1.toFixed(3),
      x2_m: +q.x2.toFixed(3),
      z2_m: +q.z2.toFixed(3),
      area_sqm: +zoneArea(q).toFixed(2),
    })),
    entry: l.entry,
    vendors: l.vendors.map((v) => ({ name: v.name, color: v.color, contact: v.contact ?? '' })),
    tables: l.units.map((u) => ({
      stall: num[u.id],
      zone: zoneOf(l, u)?.id ?? null,
      type: u.type,
      width_m: dims(l, u).w,
      depth_m: dims(l, u).d,
      x_m: u.x,
      y_m: u.z,
      rotation_deg: u.rot,
      vendor: u.vendor !== null ? l.vendors[u.vendor]?.name ?? null : null,
    })),
  };
}
