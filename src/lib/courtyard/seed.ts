import { VENDOR_PALETTE, emptyLayout } from './constants';
import { clampInside, snap, uid, zones } from './geometry';
import type { Layout, Unit } from './types';

/** A plausible starting arrangement: two rows in the court, tables down both shopfronts. */
export function seedLayout(): Layout {
  const l: Layout = {
    ...emptyLayout(),
    vendors: [
      { name: 'Himalayan Handicrafts', color: VENDOR_PALETTE[0], contact: '' },
      { name: 'Newa Kitchen', color: VENDOR_PALETTE[1], contact: '' },
      { name: 'Baghbazar Books', color: VENDOR_PALETTE[2], contact: '' },
      { name: 'Thamel Spice Co.', color: VENDOR_PALETTE[3], contact: '' },
    ],
  };
  const [court, hall] = zones(l);
  const units: Unit[] = [];

  [3.6, 9.8].forEach((z, row) => {
    for (let i = 0; i < 7; i++) {
      const x = 2.4 + i * 3.3;
      if (x > court.x2 - 1.8) break;
      units.push({
        id: uid(),
        type: row === 0 ? 's2' : 't3',
        x: snap(x), z: snap(z), rot: 0,
        vendor: i < 3 ? row : i < 5 ? 2 : null,
      });
    }
  });

  const zA = hall.z1 + 0.5;
  const zB = hall.z2 - 0.5;
  let k = 0;
  for (let x = hall.x1 + 2.2; x < hall.x2 - 1.6; x += 2.8) {
    for (const z of [zA, zB]) {
      units.push({
        id: uid(), type: 't1', x: snap(x), z: snap(z), rot: 0,
        vendor: k < 6 ? 3 : k < 10 ? 2 : null,
      });
      k++;
    }
  }
  l.units = units.map((u) => clampInside(l, u));
  return l;
}
