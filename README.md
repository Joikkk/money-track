# Money Track

Personal expense tracker with deterministic chat-speed input (zero AI API cost), flexible per-category budgets, linear run-rate end-of-month forecasting, daily/weekly recaps, talangin (split bill) tracking, and UTF-8 BOM CSV export.

## Stack

- **Web:** Next.js App Router, TypeScript, Tailwind CSS, Recharts
- **Backend & Auth:** Supabase (PostgreSQL, Row Level Security, Email + Password Auth with public sign-up disabled)
- **Timezone:** `Asia/Jakarta` (WIB, UTC+7)

## Setup

1. **Supabase Database:** Run [`supabase/migrations/0001_initial_schema.sql`](supabase/migrations/0001_initial_schema.sql) in Supabase SQL Editor.
2. **Supabase Auth:**
   - Enable **Email + Password** provider.
   - Turn **OFF** *Allow new users to sign up*.
   - Create your single private account under **Authentication → Users → Add User**.
3. **Environment Variables:** Copy `.env.example` to `.env.local` and fill:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```
4. **Run Locally:**
   ```bash
   npm install
   npm run dev
   ```

## Scripts

- `npm run dev` — Start development server
- `npm test` — Run Vitest unit tests (`parser`, `forecast`, `csv`)
- `npm run lint` — Run ESLint
- `npm run build` — Production build check
