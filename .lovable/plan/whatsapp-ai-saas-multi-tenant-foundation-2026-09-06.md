# WhatsApp AI SaaS — Multi-Tenant Foundation

A production-shaped foundation: two separate dashboards (platform owner and business), fully isolated business data, and a documented contract so a real always-on WhatsApp service can be plugged in later without redoing anything.

## What gets built

**Accounts and sign-in**
- Register, log in, log out, password reset, sessions that persist.
- Registering creates the person's profile, their business, and their membership in one step, then lands them in their business dashboard.
- Nobody can make themselves a platform owner from the browser.

**Platform owner area** (`/admin`)
Overview, Businesses, Users, WhatsApp Accounts, Usage, System Logs, Settings.
- Overview counters: businesses, active businesses, users, connected WhatsApp numbers, messages, AI requests.
- Businesses table with owner, email, phone, status, WhatsApp state, usage, created date; create business, invite/create a business user, suspend, activate, view.

**Business area** (`/app`)
Overview, Inbox, WhatsApp, Products, Knowledge Base, AI & Prompts, Customers, Orders, Usage, Settings.
- Overview: WhatsApp state, AI state, conversations, messages, customers, products, orders, recent activity.
- Inbox: conversation list + thread, "Take over" and "Return to AI".
- Products: create/edit/delete, search, filter, image upload, preview card (name, price, availability, description, image, link) shaped for rich AI replies.
- Knowledge Base: entries with title, content, category (Business, Products, FAQ, Services, Policies, Documents, Other), status, source link, file uploads.
- AI & Prompts: per-business system prompt, language (default Tanzanian Swahili, understands Swahili/English/mixed), personality, response length, on/off.
- Customers: contacts with tags, notes and stages New → Interested → Ready to Buy → Ordered → Completed → Lost.
- Orders: orders + line items, statuses Pending/Confirmed/Processing/Completed/Cancelled, delivery info, payment method, notes. No payment processing.
- Usage: this business's own message/AI/order activity.
- Settings: business name, description, phone, email, location, opening hours, delivery info, payment methods, website, social links.

**WhatsApp page — honest states only**
Connect, pairing code, QR, status, disconnect, reconnect are all present, but until the real WhatsApp service is configured every action reports "WhatsApp service not connected". No fake connected state, ever.

**Look and feel**
Light mode by default, white cards on soft grey, subtle borders, readable dark text, works on phones. Every screen has real loading, empty, success and error states.

## Technical section

Stack here is TanStack Start (React + TypeScript) on Lovable Cloud (Supabase: Postgres, Auth, Storage). Server work runs in server functions / server routes — no separate Node service needed, and no Supabase edge functions.

**Database migration** (single migration, with GRANTs + RLS + indexes):
`profiles, businesses, business_members, whatsapp_accounts, contacts, conversations, messages, products, knowledge_base, knowledge_documents, business_settings, ai_prompts, orders, order_items, usage_events, audit_logs` — each business-owned table carries `business_id`, `created_at`, `updated_at`, FKs, and indexes on `business_id`, `phone`, `jid`, `conversation_id`, `created_at`, order status, product name/category/tags.

**Roles / isolation:** `app_role` enum (`SUPER_ADMIN`, `BUSINESS_USER`) in a separate `user_roles` table, never on profiles. Security-definer helpers `has_role(uid, role)` and `is_business_member(uid, business_id)`; every policy is `USING (public.is_business_member(auth.uid(), business_id) OR public.has_role(auth.uid(),'SUPER_ADMIN'))` with matching insert/update checks, so a forged `business_id` from the browser is rejected by the database. Membership rows are insert-guarded so a user can only self-attach as owner of a business they just created.

**Enums:** connection_state (CONNECTING/CONNECTED/DISCONNECTED/RECONNECTING), ai_mode (AI_ACTIVE/HUMAN_ACTIVE), sender_type (CUSTOMER/AI/HUMAN), order_status, contact_stage, kb_category, business_status.

**Storage buckets:** `product-images` (public read), `business-assets`, `knowledge-files` (private), all with `business_id` as the first path segment and policies keyed on that segment.

**Service layer** (`src/services/*`: auth, business, whatsapp, ai, knowledge, products, customers, conversations, orders, usage, admin) — plain typed modules; UI components hold no query logic.

**WhatsApp contract:** `src/services/whatsapp/contract.ts` defines the typed interface (`status, connect, disconnect, reconnect, pairingCode, qr`) plus the payload types. A server-side adapter calls `WHATSAPP_WORKER_URL` with `WHATSAPP_WORKER_TOKEN`; when either is unset every call returns a typed `SERVICE_UNAVAILABLE` result that the UI renders as "WhatsApp service not connected". Inbound worker traffic lands on shared-secret-verified public server routes under `src/routes/api/public/whatsapp/*` (`inbound-message`, `connection-state`) which resolve `business_id` from the WhatsApp account, never from the request body.

**Gemini:** server-only `src/lib/gemini.server.ts` reading `GEMINI_API_KEY` / `GEMINI_MODEL` inside handlers, with a `buildAiReply()` pipeline that assembles business profile + AI prompt + conversation history + relevant knowledge + relevant products + the customer message, and writes the reply against `business_id` + `conversation_id`. Keyword/`ILIKE` retrieval only — no vector infrastructure. If the key is absent, AI features surface a clear configuration error.

**Secrets:** only `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` reach the browser. `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `WHATSAPP_WORKER_URL`, `WHATSAPP_WORKER_TOKEN` are server-only. Gemini and worker secrets are requested through the secure secret form.

**Out of scope** (explicitly not built): payments, subscriptions, billing, RAG/vector DB, marketplace, advanced analytics, extra admin tiers.

**README** covering architecture, Cloud/Supabase setup, database, auth, RLS, storage, env vars, local dev, creating the first platform owner, creating businesses, how isolation works, the WhatsApp API contract, worker integration, Gemini, and production deployment.

## Notes
- Cloud (database, auth, storage) is switched on as the first step.
- The first platform-owner account is granted its role with a SQL statement documented in the README — never through the sign-up form.
- Scope is large; I'll build database + auth + isolation + both dashboard shells first, then fill each business page.
