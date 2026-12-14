# Alcovia Onboarding & Engagement Engine

Zero-touch student onboarding and engagement engine built with Next.js App Router, TypeScript, Tailwind, Supabase Postgres, Luxon (`Asia/Kolkata`), and a standalone Node.js outbox worker.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, and `ADMIN_ACCESS_KEY`.
3. Apply both SQL migrations in `supabase/migrations/` (`202612120001_initial_onboarding.sql` and `202612120002_full_onboarding.sql`) via the Supabase SQL Editor (or `supabase db push`).
4. Run the web app and worker in separate terminals:
   ```bash
   npm run dev
   npm run worker
   ```
5. Open `http://localhost:3000/admin` and unlock with `ADMIN_ACCESS_KEY` (default: `alcovia-admin-dev-key`).

## Key Assumptions & Defaults

- **Enrollment convergence**: Both payment webhooks and admin trial grants supply a stable `enrollment_key` (e.g., `enr_aarav_sharma`) plus an `event_id` dedupe key so duplicate callbacks or repeated clicks never create a second onboarding.
- **Quiet hours & reminders**: Notifications are allowed from **8:00 AM inclusive to 8:00 PM exclusive IST**. Default reminder interval is **4 hours**, escalating after **3 reminders** and stopping after **6 reminders**.
- **Idempotency & replay**: Outbox jobs carry a deterministic `delivery_key` and write a `delivery_receipts` row before completion; a real provider would use equivalent idempotency keys or webhook reconciliation.
- **Security**: Parent onboarding tokens are 32-byte random values stored as SHA-256 hashes; `/admin` and `/api/admin/*` require `ADMIN_ACCESS_KEY`.
