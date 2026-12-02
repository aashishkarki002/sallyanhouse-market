# Courtyard stall planner — Next.js port

The single-file planner, split into typed modules for a Next.js App Router project.
Behaviour is identical: the geometry, numbering, auto-arrange and link encoding were
re-tested after the port and produce the same results (36 seeded tables, C01–C14 in
the courtyard, H01–H22 down the hallway, 86.9 m² footprint).

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in MONGODB_URI; ADMIN_PASSWORD is optional locally
npm run dev                  # http://localhost:3000 → /courtyard
```

## Deploy to Vercel

1. Push this folder to a GitHub repo. `.gitignore` keeps `.env*`, `node_modules`
   and `.next` out of it — check `git status` before your first commit.
2. In Vercel, **Add New → Project**, import the repo. Framework preset: Next.js,
   no build settings to change.
3. Under **Settings → Environment Variables** add:

   | Name | Value |
   | --- | --- |
   | `MONGODB_URI` | your Atlas connection string |
   | `MONGODB_DB` | `sallyan-market` (optional, that is the default) |
   | `NEXT_PUBLIC_SITE_URL` | your domain, e.g. `https://courtyard.example.com`, no trailing slash |
   | `ADMIN_USER` | login name for the planner (defaults to `admin`) |
   | `ADMIN_PASSWORD` | a long random password — **required**; without it `/courtyard` returns 503 |

4. In MongoDB Atlas → **Network Access**, allow `0.0.0.0/0`. Vercel functions
   do not have fixed IP addresses, so an IP allow-list will block them.
5. Deploy. Add your domain under **Settings → Domains**, and redeploy after
   changing `NEXT_PUBLIC_SITE_URL` — it is baked in at build time.

`/courtyard` and `/api/courtyard/*` ask for the admin login. Vendor links
(`/stall/<token>`) stay public, are `noindex`, and `robots.txt` disallows everything.
Vendor links are built from `NEXT_PUBLIC_SITE_URL`; if it is unset they use the
Vercel production domain, and locally the address you opened the page on.

## Files

```
src/lib/courtyard/
  types.ts        Layout, Unit, Vendor, Zone — the shared vocabulary
  constants.ts    table sizes, palette, default dimensions off DWG A-03
  geometry.ts     zones, bounds, clamping, numbering, stats, auto-arrange   (pure)
  codec.ts        compact layout encoding + URL-fragment-safe escaping      (pure)
  seed.ts         a plausible starting arrangement                          (pure)
  store.ts        Mongo read/write + vendor-token lookup                    (server)
src/lib/mongoose.ts            cached connection (dev reloads leak sockets otherwise)
src/models/CourtyardLayout.ts  Mongoose schema
src/components/courtyard/
  useCourtyardLayout.ts   reducer: every edit is one action
  PlanCanvas.tsx          2D editable plan (canvas)
  Scene3D.tsx             Three.js view
  VendorView.tsx          read-only vendor view
  CourtyardPlanner.tsx    admin shell
  courtyard.module.css
src/app/
  courtyard-labels.css          global, because Scene3D creates labels imperatively
  courtyard/page.tsx            admin (server) -> CourtyardAdmin (client)
  courtyard/CourtyardAdmin.tsx  dynamic import with ssr:false + save handler
  stall/[token]/page.tsx        vendor link, resolved server-side
  stall/[token]/StallView.tsx
  api/courtyard/layout/route.ts GET + PUT
```

Everything under `lib/courtyard` except `store.ts` is pure and framework-free, so it
runs in the browser, on the server and in tests. That split is the main reason to port
rather than paste: the rules about what a legal layout is now live in one place.

## Install

```bash
npm i three mongoose
npm i -D @types/three
```

`.env.local`:

```
MONGODB_URI=mongodb+srv://...
```

Copy `src/` into your project. If you don't use the `@/*` path alias, adjust the
imports or add to `tsconfig.json`:

```json
{ "compilerOptions": { "paths": { "@/*": ["./src/*"] } } }
```

## The one thing that will bite you

Three.js reads `window` at module scope, so the planner **cannot be server-rendered**:

```tsx
const CourtyardPlanner = dynamic(
  () => import('@/components/courtyard/CourtyardPlanner'),
  { ssr: false },
);
```

`CourtyardAdmin.tsx` and `StallView.tsx` already do this. Import `Scene3D` directly
from a server component and you get `ReferenceError: window is not defined` at build.

## Vendor links

In the artifact the whole layout rode in the URL fragment because there was no
backend. Here there is one, so a vendor link is `/stall/<token>`:

- each vendor gets a random token when the layout is saved;
- tokens survive re-saves, so links already sent keep working;
- the layout is fetched server-side, so a vendor always sees the current arrangement;
- a vendor cannot reach another vendor's view by editing the URL.

`codec.ts` keeps the self-contained encoding anyway. It's useful for seeding, for
tests, and if you ever want a link that works with no database at all.

## Still to wire up

- **Admin auth is HTTP Basic** (`src/middleware.ts`). Enough for one admin; swap in
  a real session if more people need their own logins.
- **Vendor references are array indices.** Fine inside one document, but if you later
  split vendors into their own collection, change `Unit.vendor` to an ObjectId — the
  reducer's `removeVendor` case is the only place that re-indexes.

## Hallway width

`DEFAULT_HALL.w = 3.5` m is an estimate from the photographed drawing, not a measured
figure. It lives in the layout, not in the code, so the admin can correct it in the
Spaces panel — but the default is a guess and the corridor's usefulness is sensitive
to it (at 3.5 m two rows of 1.8 × 0.9 tables leave 1.35 m of walkway; at 3.0 m they
leave 0.85 m and it stops working).
