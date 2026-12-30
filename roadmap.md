# Roadmap

- [x] Business dashboard pages (Overview, Inbox, Products, Knowledge Base, AI & Prompts, Customers, Orders, Usage, Settings)
- [x] Landing page on `/`
- [x] `/app/whatsapp` page (honest states only)
- [x] Seven owner pages under `/admin`
- [x] Public endpoints for the WhatsApp service (`inbound-message`, `connection-state`)
- [x] AI reply logic (`buildAiReply`)
- [x] Fix the WhatsApp connect endpoint
- [x] README
- [x] Downloadable WhatsApp worker service + setup instructions
- [x] Set WHATSAPP_WORKER_TOKEN (shared with worker)
- [x] Set WHATSAPP_WORKER_URL once the worker is hosted
- [x] Business onboarding screen for new accounts (creates business + owner membership)
- [ ] End-to-end test: create business → connect WhatsApp via pairing code (needs deployed Railway services and a phone to link)
- [x] Complete Railway deployment files, environment template and step-by-step guide
- [x] Verify deployment configuration and preview after package update (build OK; public pages render without runtime errors; Railway Docker deployment still needs external verification)
- [ ] Verify external deployment with a new independent backend (needs user's hosting account and new backend credentials)

## Current request
- [x] New subscriptions, monthly/annual pricing and Marketplace add-on
- [x] Protected catalog/link/order-status integration and worker text sending
- [x] Reliable order creation (redelivered messages reuse the same order), receipts and retryable Marketplace delivery from Orders
- [x] Growth bookings screen and weekly report; Business branches, staff (3) and second WhatsApp number
- [x] Tests for plan rules and Marketplace link/status rules; downloadable source
- [ ] Run `supabase/self-host/003_zetiora_integration.sql` again on the production database (adds the weekly report and the staff plan-limit fix) — needs the owner's database access
- [ ] Live Marketplace/WhatsApp verification (needs both deployments, shared secret and a phone)
