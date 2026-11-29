# Nonzz's Brew Haus

Pickup ordering for a home coffee business: menu → basket → pickup slot → InstaPay payment → owner confirms.
Owner admin: orders board, payments, search, menu, schedule, inventory, recipes, margins, dashboard, customers.

- Live site: https://nonzbrewhaus-6fz7.vercel.app (admin at `/admin`)
- Plan and decisions: [PLAN.md](PLAN.md) · brand files: [brand/](brand/)
- Stack: Next.js 16 (App Router, Cache Components) on Vercel · Supabase (Postgres, Auth, Storage, Realtime, pg_cron, Edge Functions)

## Set up on a new computer

1. Install **Node.js LTS** and **Git** (Windows: `winget install OpenJS.NodeJS.LTS Git.Git GitHub.cli`).
2. `git clone https://github.com/nonzbrewhaus/nonzbrewhaus.git` and `cd nonzbrewhaus`
3. `npm install`
4. Create `.env.local` in the project folder (copy it from the old computer; it is never committed). It needs at least:
   ```
   NEXT_PUBLIC_SUPABASE_URL=https://zcsnxobgdzczzcxbczfu.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key from Supabase → Project Settings → API Keys>
   ```
   (Push-notification keys `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_HOOK_SECRET` are only needed once
   that feature ships — see `supabase/pending/`.)
5. `npm run dev` → http://localhost:3000 · `npm test` · `npm run lint` · `npm run build`

Pushing to `main` deploys to Vercel automatically. Vercel and Supabase hold their own copies of the settings, so the
live site doesn't depend on any one computer.

## Database

- Every schema change is in `supabase/migrations/` (already applied to the live project, in order).
- `supabase/seed.sql`, `supabase/seed_inventory.sql`: starter menu, hours, ingredients, recipes (already loaded).
- `supabase/pending/`: written but **not applied** (phone notifications — waiting for the owner's OK).
- `supabase/functions/low-stock-email`: daily low-stock email (needs the `RESEND_API_KEY` secret in Supabase).
- The owner's admin email lives only in the `admins` table, not in this repo.
