import mongoose from 'mongoose';

/**
 * Cached connection: Next.js reloads modules on every request in dev, so a plain
 * connect() leaks sockets until Mongo refuses new ones.
 */
const uri = process.env.MONGODB_URI;

interface Cached { conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null }
const globalCache = globalThis as unknown as { _mongoose?: Cached };
const cached: Cached = globalCache._mongoose ?? { conn: null, promise: null };
globalCache._mongoose = cached;

export async function dbConnect() {
  if (cached.conn) return cached.conn;
  if (!uri) throw new Error('MONGODB_URI is not set');
  if (!cached.promise) {
    cached.promise = mongoose.connect(uri, {
      bufferCommands: false,
      // without this, a URI with no /<db> path writes to Mongo's default "test" database
      dbName: process.env.MONGODB_DB || 'sallyan-market',
    });
  }
  cached.conn = await cached.promise;
  return cached.conn;
}
