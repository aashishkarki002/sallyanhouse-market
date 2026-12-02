import type { Layout, TableSizes, TableType, TableTypeKey } from './types';

/** Read off the ground floor plan, DWG A-03: OPEN COURT YARD 25134 x 13432 mm. */
export const DEFAULT_COURT = { w: 25.134, d: 13.432 };

/**
 * The corridor between Rental Space 1-12. The length is taken from the dimension
 * chain down the wing; the width is an estimate and is meant to be corrected in
 * the UI, which is why it lives in the layout rather than being hard-coded.
 */
export const DEFAULT_HALL = { l: 34.0, w: 3.5 };

/** 0.25 m placement grid. */
export const SNAP = 0.25;
/** 400 mm columns, per the plan. */
export const COLUMN = 0.4;
/** Facade height used by the 3D view. */
export const FACADE_H = 7.6;

export const TABLE_TYPES: Record<TableTypeKey, TableType> = {
  t1: { label: 'Table S', w: 1.5, d: 0.75, kind: 'table', note: '1.50 × 0.75 m' },
  t2: { label: 'Table M', w: 1.8, d: 0.9, kind: 'table', note: '1.80 × 0.90 m' },
  t3: { label: 'Table L', w: 2.4, d: 1.2, kind: 'table', note: '2.40 × 1.20 m' },
  s1: { label: 'Stall 2×2', w: 2.0, d: 2.0, kind: 'stall', note: '2.00 × 2.00 m canopy' },
  s2: { label: 'Stall 3×2', w: 3.0, d: 2.0, kind: 'stall', note: '3.00 × 2.00 m canopy' },
  s3: { label: 'Stall 3×3', w: 3.0, d: 3.0, kind: 'stall', note: '3.00 × 3.00 m canopy' },
};

export const TABLE_TYPE_KEYS = Object.keys(TABLE_TYPES) as TableTypeKey[];

/** Smallest and largest side, in metres, the size editor accepts. */
export const SIZE_MIN = 0.3;
export const SIZE_MAX = 10;

export const defaultSizes = (): TableSizes =>
  Object.fromEntries(
    TABLE_TYPE_KEYS.map((k) => [k, { w: TABLE_TYPES[k].w, d: TABLE_TYPES[k].d }]),
  ) as TableSizes;

/**
 * Fill in any size a stored or decoded layout is missing (older saves have none),
 * and drop values outside the accepted range.
 */
export function normalizeSizes(s?: Partial<Record<string, { w?: unknown; d?: unknown }>> | null): TableSizes {
  const ok = (v: unknown): v is number =>
    typeof v === 'number' && Number.isFinite(v) && v >= SIZE_MIN && v <= SIZE_MAX;
  const out = defaultSizes();
  for (const k of TABLE_TYPE_KEYS) {
    const v = s?.[k];
    if (ok(v?.w)) out[k].w = v.w;
    if (ok(v?.d)) out[k].d = v.d;
  }
  return out;
}

export const VENDOR_PALETTE = [
  '#e0843c', '#4f9dd4', '#6cbf73', '#c76bbd', '#d9b23f', '#5fc6bb',
  '#e0655f', '#8c86e0', '#8fae4d', '#d98fa6', '#4da3a0', '#bf8b5a',
];

export const emptyLayout = (): Layout => ({
  court: { ...DEFAULT_COURT },
  hall: { ...DEFAULT_HALL },
  entry: 'H',
  sizes: defaultSizes(),
  vendors: [],
  units: [],
});
