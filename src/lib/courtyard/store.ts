import { randomBytes } from 'crypto';
import { dbConnect } from '@/lib/mongoose';
import { CourtyardLayout } from '@/models/CourtyardLayout';
import { emptyLayout, normalizeSizes } from './constants';
import type { Layout } from './types';

const DEFAULT_KEY = 'sallyan-courtyard';
export const newToken = () => randomBytes(9).toString('base64url');

type StoredVendor = { name: string; color: string; contact?: string | null; token: string };
type StoredUnit = {
  uid: string; type: string; x: number; z: number; rot: number; vendor?: number | null;
};

/** Document shape -> the Layout the components use. Tokens are left behind. */
function toLayout(doc: {
  court: { w: number; d: number };
  hall: { l: number; w: number };
  entry?: string | null;
  sizes?: Record<string, { w?: number; d?: number }> | null;
  vendors?: StoredVendor[];
  units?: StoredUnit[];
}): Layout {
  return {
    court: { w: doc.court.w, d: doc.court.d },
    hall: { l: doc.hall.l, w: doc.hall.w },
    entry: doc.entry === 'W' ? 'W' : 'H',
    sizes: normalizeSizes(doc.sizes),
    vendors: (doc.vendors ?? []).map((v) => ({
      name: v.name, color: v.color, contact: v.contact ?? '',
    })),
    units: (doc.units ?? []).map((u) => ({
      id: u.uid,
      type: u.type as Layout['units'][number]['type'],
      x: u.x,
      z: u.z,
      rot: u.rot as Layout['units'][number]['rot'],
      vendor: u.vendor ?? null,
    })),
  };
}

export async function loadLayout(key = DEFAULT_KEY): Promise<Layout> {
  await dbConnect();
  const doc = await CourtyardLayout.findOne({ key }).lean();
  if (!doc) return emptyLayout();
  return toLayout(doc as never);
}

/** Saves the layout, minting a token for any vendor that does not have one yet. */
export async function saveLayout(layout: Layout, key = DEFAULT_KEY) {
  await dbConnect();
  const existing = await CourtyardLayout.findOne({ key });
  const prior: StoredVendor[] = (existing?.vendors as StoredVendor[] | undefined) ?? [];

  const vendors = layout.vendors.map((v, i) => ({
    name: v.name,
    color: v.color,
    contact: v.contact ?? '',
    // keep the token if this slot already had one, so links already sent keep working
    token: prior[i]?.token ?? newToken(),
  }));

  const payload = {
    key,
    court: layout.court,
    hall: layout.hall,
    entry: layout.entry,
    sizes: normalizeSizes(layout.sizes),
    vendors,
    units: layout.units.map((u) => ({
      uid: u.id, type: u.type, x: u.x, z: u.z, rot: u.rot, vendor: u.vendor,
    })),
  };

  const saved = await CourtyardLayout.findOneAndUpdate({ key }, payload, {
    new: true, upsert: true, setDefaultsOnInsert: true,
  }).lean();

  return {
    layout: toLayout(saved as never),
    tokens: vendors.map((v) => v.token),
  };
}

/** Resolve a vendor link token to the layout plus which vendor it points at. */
export async function loadByVendorToken(token: string) {
  await dbConnect();
  const doc = await CourtyardLayout.findOne({ 'vendors.token': token }).lean();
  if (!doc) return null;
  const d = doc as never as { vendors: StoredVendor[] };
  const index = d.vendors.findIndex((v) => v.token === token);
  if (index < 0) return null;
  return { layout: toLayout(doc as never), vendorIndex: index };
}

export async function vendorTokens(key = DEFAULT_KEY): Promise<string[]> {
  await dbConnect();
  const doc = await CourtyardLayout.findOne({ key }).lean();
  const d = doc as never as { vendors?: StoredVendor[] } | null;
  return (d?.vendors ?? []).map((v) => v.token);
}
