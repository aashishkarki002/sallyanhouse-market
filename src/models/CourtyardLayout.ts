import { Schema, model, models, type InferSchemaType, type Model } from 'mongoose';

/**
 * One stored arrangement of the courtyard and hallway.
 *
 * Vendors carry a random token so a vendor link is /stall/<token> rather than an
 * encoded payload: the link stays short, the layout can change after it is sent,
 * and nobody can enumerate other vendors by editing the URL.
 */
const VendorSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    color: { type: String, required: true },
    contact: { type: String, default: '' },
    token: { type: String, required: true, index: true },
  },
  { _id: false },
);

const UnitSchema = new Schema(
  {
    uid: { type: String, required: true },
    type: { type: String, required: true, enum: ['t1', 't2', 't3', 's1', 's2', 's3'] },
    x: { type: Number, required: true },
    z: { type: Number, required: true },
    rot: { type: Number, required: true, enum: [0, 90, 180, 270], default: 0 },
    /** index into vendors, or null when unassigned */
    vendor: { type: Number, default: null },
  },
  { _id: false },
);

const CourtyardLayoutSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'sallyan-courtyard' },
    court: {
      w: { type: Number, required: true },
      d: { type: Number, required: true },
    },
    hall: {
      l: { type: Number, required: true },
      w: { type: Number, required: true },
    },
    entry: { type: String, enum: ['H', 'W'], default: 'H' },
    /** { t1: { w, d }, ... } in metres; missing keys fall back to the defaults */
    sizes: { type: Schema.Types.Mixed, default: undefined },
    vendors: { type: [VendorSchema], default: [] },
    units: { type: [UnitSchema], default: [] },
  },
  { timestamps: true },
);

export type CourtyardLayoutDoc = InferSchemaType<typeof CourtyardLayoutSchema>;

export const CourtyardLayout =
  (models.CourtyardLayout as Model<CourtyardLayoutDoc>) ??
  model<CourtyardLayoutDoc>('CourtyardLayout', CourtyardLayoutSchema);
