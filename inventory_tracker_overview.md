# Inventory Tracker — Implementation Overview
> Next.js · Supabase · OpenAI

---

## 1. The Problem

Small store owners lose significant time manually entering supplier receipts and purchase orders into their inventory systems. The root causes compound each other:

- **Vendor receipts use cryptic abbreviations and internal codes** (e.g. "BNLS CK BRST") that don't match the store's product catalog.
- **UPCs on supplier documents often differ from the store's own POS barcodes**, causing lookup failures.
- **Manual data entry introduces errors** that ripple into inaccurate stock levels, bad reorder decisions, and disconnected systems.

The downstream effects are real: staff waste hours on data entry, shelves run out unexpectedly, and owners lack confidence in their inventory numbers.

---

## 2. The Solution

Inventory Tracker is an AI-powered platform that eliminates manual receipt entry. A store owner snaps a photo of any supplier receipt. The system extracts the data, matches every line item to the store's product catalog using AI, updates stock levels automatically, and syncs everything with the POS in real time.

| Capability | Description |
|---|---|
| Receipt capture | Mobile photo upload or email/Drive import |
| OCR extraction | Veryfi or Nanonets returns clean structured JSON per line item |
| AI matching | OpenAI resolves abbreviations, fuzzy names, and vendor-specific codes to the store's master catalog |
| Inventory update | Supabase Postgres updated instantly with correct quantities and landed costs |
| POS sync | Two-way real-time sync with Clover (and Square in Phase 2) via REST + webhooks |
| Learning loop | Owner corrections feed back into vendor mapping tables, improving accuracy over time |

---

## 3. Technology Stack

| Technology | Role |
|---|---|
| **Next.js 14** | App Router for server components, API routes for webhooks and OCR callbacks, and the owner-facing dashboard UI |
| **Supabase** | Postgres database, Row Level Security for multi-tenant data isolation, Realtime subscriptions for live stock updates, Edge Functions for matching logic, and Storage for receipt images |
| **OpenAI GPT-4o** | Powers the intelligent matching engine — takes raw OCR line items and resolves them to products in the store's catalog, even with abbreviations or missing UPCs |
| **Veryfi / Nanonets** | Specialist receipt OCR. Returns structured JSON (vendor, date, line items, totals) with higher accuracy than generic vision models |
| **Clover REST API v3** | Official POS integration. Webhooks notify Inventory Tracker of sales; Edge Functions push stock changes back to Clover |
| **Vercel** | Next.js hosting — zero-config deploys, edge middleware, and environment variable management |

---

## 4. End-to-End Flow

**Step 1 — Receipt capture**
Owner opens the web or mobile app and uploads a photo of a supplier receipt. The image is stored in Supabase Storage and a receipt record is created with status `pending_ocr`.

**Step 2 — OCR extraction**
A Supabase Edge Function sends the image to Veryfi (or Nanonets). The OCR provider returns structured JSON containing vendor name, receipt date, and all line items with raw descriptions, codes, quantities, and prices.

**Step 3 — AI matching**
A second Edge Function sends each raw line item to OpenAI GPT-4o along with the store's product catalog (or a relevant subset). The model resolves each item to a `product_id`, returning a confidence score. High-confidence matches are auto-applied; low-confidence ones enter the owner's review queue.

**Step 4 — Inventory update**
Once a receipt is approved (automatically or by the owner), an `inventory_transaction` row is inserted for each matched line item. A Postgres trigger fires and updates `qty_on_hand` in the inventory table in real time.

**Step 5 — POS sync**
The inventory change triggers a Supabase Realtime event, which an Edge Function listens to. The function calls the Clover REST API to push updated stock levels. Separately, Clover webhooks POST sale events to a Next.js API route, which deducts sold quantities from inventory.

**Step 6 — Learning loop**
When the owner corrects a match in the review queue, the confirmed mapping is written to `vendor_item_mappings`. The next receipt from the same vendor with the same code will auto-match with 100% confidence.

---

## 5. Files to Create

### 5.1 Project Root & Config

| File | Purpose |
|---|---|
| `.env.local` | Supabase URL/anon key, OpenAI API key, Veryfi credentials, Clover API credentials |
| `next.config.ts` | Next.js config — image domains, env exposure, API rewrites |
| `middleware.ts` | Auth guard using Supabase SSR — redirects unauthenticated users to /login |
| `tailwind.config.ts` | Tailwind CSS config with custom brand colors |

### 5.2 Supabase

| File | Purpose |
|---|---|
| `supabase/migrations/001_initial_schema.sql` | Full schema — all tables, enums, triggers, RLS policies |
| `supabase/seed.sql` | Demo store, vendor, and product data for local development |
| `supabase/functions/process-receipt/index.ts` | Edge Function — receives `receipt_id`, calls OCR provider, writes raw JSON back to receipts table |
| `supabase/functions/match-line-items/index.ts` | Edge Function — takes OCR output, calls OpenAI for matching, writes results to `receipt_line_items` |
| `supabase/functions/sync-to-pos/index.ts` | Edge Function — listens to inventory Realtime events, pushes stock updates to Clover REST API |
| `supabase/functions/clover-webhook/index.ts` | Edge Function — receives Clover sale webhooks, deducts quantities, writes `inventory_transactions` |

### 5.3 Next.js App Router — Layout & Auth

| File | Purpose |
|---|---|
| `app/layout.tsx` | Root layout — fonts, global CSS, Supabase session provider |
| `app/(auth)/login/page.tsx` | Login page — email/password via Supabase Auth |
| `app/(auth)/register/page.tsx` | New account + store setup wizard |
| `app/(auth)/callback/route.ts` | OAuth callback handler for Supabase Auth |

### 5.4 Dashboard

| File | Purpose |
|---|---|
| `app/(dashboard)/layout.tsx` | Dashboard shell — sidebar nav, top bar, store context provider |
| `app/(dashboard)/page.tsx` | Home — KPI cards (items low in stock, pending receipts, recent activity) |
| `app/(dashboard)/inventory/page.tsx` | Full product list with search, filter by category, sort by qty on hand |
| `app/(dashboard)/inventory/[productId]/page.tsx` | Product detail — edit product info, view transaction history, adjust stock manually |
| `app/(dashboard)/receipts/page.tsx` | Receipt list — all receipts with status badges (pending_ocr, pending_review, approved) |
| `app/(dashboard)/receipts/new/page.tsx` | Upload flow — drag-and-drop image upload, triggers `process-receipt` Edge Function |
| `app/(dashboard)/receipts/[receiptId]/page.tsx` | Receipt detail — shows OCR output alongside matched products; owner confirms or corrects each line |
| `app/(dashboard)/vendors/page.tsx` | Vendor list with link to their mapping history |
| `app/(dashboard)/vendors/[vendorId]/page.tsx` | Vendor detail — all confirmed and pending item mappings for this vendor |
| `app/(dashboard)/settings/page.tsx` | Store settings — POS connection (Clover OAuth), OCR provider selection, timezone |

### 5.5 Next.js API Routes

| File | Purpose |
|---|---|
| `app/api/receipts/upload/route.ts` | POST — accepts multipart image, stores to Supabase Storage, creates receipt row, invokes `process-receipt` Edge Function |
| `app/api/receipts/[receiptId]/approve/route.ts` | POST — marks receipt approved, inserts `inventory_transactions` for all confirmed line items |
| `app/api/receipts/[receiptId]/line-items/[lineItemId]/route.ts` | PATCH — owner corrects a match; updates `product_id`, writes to `vendor_item_mappings` |
| `app/api/clover/webhook/route.ts` | POST — Clover webhook receiver; validates HMAC signature, forwards to `clover-webhook` Edge Function |
| `app/api/inventory/adjust/route.ts` | POST — manual stock adjustment; writes an adjustment `inventory_transaction` |

### 5.6 Shared Library (`lib/`)

| File | Purpose |
|---|---|
| `lib/supabase/client.ts` | Browser-side Supabase client (singleton) |
| `lib/supabase/server.ts` | Server-side Supabase client using cookies for SSR auth |
| `lib/supabase/middleware.ts` | Session refresh helper used by `middleware.ts` |
| `lib/openai/match.ts` | OpenAI call — takes raw line items + product catalog, returns matches with confidence scores |
| `lib/openai/prompts.ts` | Centralised prompt templates for the matching engine |
| `lib/ocr/veryfi.ts` | Veryfi API wrapper — submits image, polls for result, returns normalised line items |
| `lib/pos/clover.ts` | Clover REST API client — update inventory item quantities, look up items by UPC |
| `lib/utils/matching.ts` | Confidence thresholds, auto-apply rules, review queue logic |
| `lib/utils/inventory.ts` | Helpers for computing landed cost, reorder alerts, qty formatting |

### 5.7 UI Components (`components/`)

| File | Purpose |
|---|---|
| `components/receipts/ReceiptUploader.tsx` | Drag-and-drop upload zone with preview and upload progress |
| `components/receipts/LineItemReview.tsx` | Side-by-side view of raw OCR text and matched product; confirm / correct UI |
| `components/receipts/MatchBadge.tsx` | Colour-coded confidence badge (auto-matched, needs review, confirmed) |
| `components/inventory/ProductTable.tsx` | Paginated, searchable product list with inline low-stock indicators |
| `components/inventory/StockAdjustModal.tsx` | Modal for manual stock adjustments with reason selection |
| `components/dashboard/KPICard.tsx` | Stat card — label, value, trend arrow, optional colour coding |
| `components/dashboard/RecentActivity.tsx` | Live feed of recent `inventory_transactions` using Supabase Realtime |
| `components/ui/` | Base design system — Button, Input, Select, Badge, Modal, Toast (shadcn/ui or custom) |

### 5.8 Types

| File | Purpose |
|---|---|
| `types/database.ts` | Auto-generated Supabase types (`supabase gen types typescript`) |
| `types/index.ts` | App-level types — `MatchResult`, `OCRLineItem`, `ReceiptWithItems`, etc. |

---

## 6. Success Metrics

| Metric | Target |
|---|---|
| Auto-match rate | ≥ 80% of receipt line items matched without owner intervention |
| Manual entry | Near-zero for routine purchases after vendor mappings are established |
| Sync accuracy | POS stock levels match physical counts within 1% variance |
| Processing time | Receipt fully processed in under 60 seconds |
| Pilot feedback | Store owners rate ease of use ≥ 4/5 in post-pilot survey |
