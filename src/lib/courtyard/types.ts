/** Shared types for the Sallyan House courtyard + hallway stall planner. */

export type TableTypeKey = 't1' | 't2' | 't3' | 's1' | 's2' | 's3';
export type Rotation = 0 | 90 | 180 | 270;
export type ZoneId = 'court' | 'hall';
/** 'H' = main entrance at the far end of the hallway, 'W' = far end of the courtyard. */
export type EntrySide = 'H' | 'W';

export interface TableType {
  label: string;
  /** metres, unrotated */
  w: number;
  d: number;
  kind: 'table' | 'stall';
  note: string;
}

export interface Vendor {
  name: string;
  color: string;
  contact?: string;
}

export interface Unit {
  id: string;
  type: TableTypeKey;
  /** centre of the table, metres, in site coordinates */
  x: number;
  z: number;
  rot: Rotation;
  /** index into Layout.vendors, or null when unassigned */
  vendor: number | null;
}

/** Width × depth in metres for each table type; editable per layout. */
export type TableSizes = Record<TableTypeKey, { w: number; d: number }>;

export interface Layout {
  court: { w: number; d: number };
  hall: { l: number; w: number };
  entry: EntrySide;
  sizes: TableSizes;
  vendors: Vendor[];
  units: Unit[];
}

export interface Zone {
  id: ZoneId;
  /** prefix used in stall numbers: C01, H01 */
  prefix: string;
  label: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface Rect {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  w: number;
  d: number;
}

export interface Issues {
  badIds: string[];
  overlaps: number;
  outOfBounds: number;
}

export interface Stats {
  total: number;
  perZone: Record<ZoneId, number>;
  assigned: number;
  footprint: number;
  circulation: number;
}
