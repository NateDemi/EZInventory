# Inventory Tracker — Technical Specification

> **Version:** 1.0  
> **Last Updated:** 2026-04-18  
> **Single Source of Truth for Implementation**

---

## 1. Project Overview

### Description
Inventory Tracker is an AI-powered inventory management platform that eliminates manual receipt entry for small store owners. Users capture supplier receipts via photo upload, the system extracts data via OCR, matches line items to the store's product catalog using AI, updates stock levels automatically, and syncs with POS systems in real-time.

### Target Users
- Small to medium retail store owners
- Grocery store operators
- Convenience store managers
- Any business receiving inventory via paper supplier receipts

### Core Value Proposition
- **80%+ auto-match rate** for receipt line items
- **Near-zero manual entry** after vendor mappings are established
- **Real-time POS synchronization** with Clover (Square in Phase 2)
- **Learning loop** that improves accuracy over time

---

## 2. Tech Stack

| Technology | Version | Role |
|------------|---------|------|
| **Next.js** | 14.x | App Router, Server Components, API Routes |
| **React** | 18.x | UI Components |
| **TypeScript** | 5.x | Type safety throughout |
| **Tailwind CSS** | 3.x | Utility-first styling |
| **shadcn/ui** | latest | Base component library |
| **Supabase** | latest | Database, Auth, Storage, Edge Functions, Realtime |
| **PostgreSQL** | 15.x (via Supabase) | Primary database |
| **OpenAI GPT-4o** | latest | AI matching engine |
| **Veryfi / Nanonets** | latest | Receipt OCR extraction |
| **Clover REST API** | v3 | POS integration |
| **Vercel** | latest | Hosting and deployment |

### Package Dependencies

```json
{
  "dependencies": {
    "next": "^14.0.0",
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "@supabase/supabase-js": "^2.x",
    "@supabase/ssr": "^0.x",
    "openai": "^4.x",
    "zod": "^3.x",
    "date-fns": "^3.x",
    "lucide-react": "^0.x",
    "class-variance-authority": "^0.x",
    "clsx": "^2.x",
    "tailwind-merge": "^2.x"
  },
  "devDependencies": {
    "typescript": "^5.x",
    "@types/react": "^18.x",
    "@types/node": "^20.x",
    "tailwindcss": "^3.x",
    "postcss": "^8.x",
    "autoprefixer": "^10.x",
    "supabase": "^1.x"
  }
}
```

---

## 3. Project Structure

```
inventory-tracker/
├── .env.local                          # Environment variables (not committed)
├── .env.example                        # Template for environment variables
├── next.config.ts                      # Next.js configuration
├── middleware.ts                       # Auth middleware
├── tailwind.config.ts                  # Tailwind CSS config
├── tsconfig.json                       # TypeScript config
├── package.json
│
├── app/
│   ├── layout.tsx                      # Root layout
│   ├── globals.css                     # Global styles
│   │
│   ├── (auth)/
│   │   ├── login/
│   │   │   └── page.tsx               # Login page
│   │   ├── register/
│   │   │   └── page.tsx               # Registration + store setup
│   │   └── callback/
│   │       └── route.ts               # OAuth callback handler
│   │
│   ├── (dashboard)/
│   │   ├── layout.tsx                 # Dashboard shell (sidebar, nav)
│   │   ├── page.tsx                   # Home / KPI dashboard
│   │   │
│   │   ├── inventory/
│   │   │   ├── page.tsx               # Product list
│   │   │   └── [productId]/
│   │   │       └── page.tsx           # Product detail
│   │   │
│   │   ├── receipts/
│   │   │   ├── page.tsx               # Receipt list
│   │   │   ├── new/
│   │   │   │   └── page.tsx           # Upload new receipt
│   │   │   └── [receiptId]/
│   │   │       └── page.tsx           # Receipt detail / review
│   │   │
│   │   ├── vendors/
│   │   │   ├── page.tsx               # Vendor list
│   │   │   └── [vendorId]/
│   │   │       └── page.tsx           # Vendor detail / mappings
│   │   │
│   │   └── settings/
│   │       └── page.tsx               # Store settings
│   │
│   └── api/
│       ├── receipts/
│       │   ├── upload/
│       │   │   └── route.ts           # POST: Upload receipt image
│       │   └── [receiptId]/
│       │       ├── approve/
│       │       │   └── route.ts       # POST: Approve receipt
│       │       └── line-items/
│       │           └── [lineItemId]/
│       │               └── route.ts   # PATCH: Update line item match
│       │
│       ├── clover/
│       │   └── webhook/
│       │       └── route.ts           # POST: Clover webhook receiver
│       │
│       └── inventory/
│           └── adjust/
│               └── route.ts           # POST: Manual adjustment
│
├── components/
│   ├── receipts/
│   │   ├── ReceiptUploader.tsx        # Drag-drop upload zone
│   │   ├── LineItemReview.tsx         # Line item matching UI
│   │   └── MatchBadge.tsx             # Confidence badge
│   │
│   ├── inventory/
│   │   ├── ProductTable.tsx           # Product list table
│   │   └── StockAdjustModal.tsx       # Manual adjustment modal
│   │
│   ├── dashboard/
│   │   ├── KPICard.tsx                # Stat card component
│   │   └── RecentActivity.tsx         # Live transaction feed
│   │
│   └── ui/                            # Base design system (shadcn/ui)
│       ├── button.tsx
│       ├── input.tsx
│       ├── select.tsx
│       ├── badge.tsx
│       ├── modal.tsx
│       ├── toast.tsx
│       ├── card.tsx
│       ├── table.tsx
│       └── ...
│
├── lib/
│   ├── supabase/
│   │   ├── client.ts                  # Browser Supabase client
│   │   ├── server.ts                  # Server Supabase client
│   │   └── middleware.ts              # Session refresh helper
│   │
│   ├── openai/
│   │   ├── match.ts                   # AI matching function
│   │   └── prompts.ts                 # Prompt templates
│   │
│   ├── ocr/
│   │   └── veryfi.ts                  # Veryfi API wrapper
│   │
│   ├── pos/
│   │   └── clover.ts                  # Clover API client
│   │
│   └── utils/
│       ├── matching.ts                # Matching logic & thresholds
│       └── inventory.ts               # Inventory helpers
│
├── types/
│   ├── database.ts                    # Supabase generated types
│   └── index.ts                       # App-level types
│
├── supabase/
│   ├── config.toml                    # Supabase local config
│   ├── seed.sql                       # Demo data
│   └── functions/
│       ├── process-receipt/
│       │   └── index.ts               # OCR processing
│       ├── match-line-items/
│       │   └── index.ts               # AI matching
│       ├── sync-to-pos/
│       │   └── index.ts               # Push to Clover
│       └── clover-webhook/
│           └── index.ts               # Handle Clover events
│
└── docs/
    └── SPEC.md                        # This file
```

---

## 4. Database Schema Reference

> **Source:** [`schema.sql`](../schema.sql)  
> **DO NOT MODIFY** — This section references the existing schema

### Enum Types

```sql
-- Receipt processing status
CREATE TYPE receipt_status AS ENUM (
  'pending_ocr',
  'pending_review',
  'approved',
  'rejected'
);

-- Line item matching status
CREATE TYPE match_status AS ENUM (
  'unmatched',
  'auto_matched',
  'confirmed',
  'skipped'
);

-- Inventory transaction types
CREATE TYPE transaction_type AS ENUM (
  'receipt_in',
  'pos_sale',
  'adjustment',
  'transfer_in',
  'transfer_out',
  'shrink'
);

-- POS sync direction
CREATE TYPE sync_direction AS ENUM ('inbound', 'outbound');

-- POS sync status
CREATE TYPE sync_status AS ENUM ('success', 'failed', 'pending');
```

### Tables

#### 4.1 profiles
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY, REFERENCES auth.users ON DELETE CASCADE |
| `email` | text | NOT NULL |
| `full_name` | text | |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.2 stores
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `owner_id` | uuid | NOT NULL REFERENCES profiles(id) ON DELETE CASCADE |
| `name` | text | NOT NULL |
| `timezone` | text | NOT NULL DEFAULT 'America/New_York' |
| `pos_config` | jsonb | `{ provider, merchant_id, access_token }` |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.3 products
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `name` | text | NOT NULL |
| `sku` | text | UNIQUE(store_id, sku) |
| `upc` | text | |
| `category` | text | |
| `unit_cost` | numeric(10,4) | |
| `retail_price` | numeric(10,4) | |
| `unit_of_measure` | text | NOT NULL DEFAULT 'EA' |
| `reorder_point` | int | NOT NULL DEFAULT 0 |
| `reorder_qty` | int | NOT NULL DEFAULT 0 |
| `is_active` | bool | NOT NULL DEFAULT true |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.4 inventory
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `product_id` | uuid | NOT NULL REFERENCES products(id) ON DELETE CASCADE, UNIQUE(store_id, product_id) |
| `qty_on_hand` | numeric(12,4) | NOT NULL DEFAULT 0 |
| `qty_reserved` | numeric(12,4) | NOT NULL DEFAULT 0 |
| `last_updated` | timestamptz | NOT NULL DEFAULT now() |

#### 4.5 vendors
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `name` | text | NOT NULL |
| `account_number` | text | |
| `contact_email` | text | |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.6 vendor_item_mappings
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `vendor_id` | uuid | NOT NULL REFERENCES vendors(id) ON DELETE CASCADE |
| `product_id` | uuid | NOT NULL REFERENCES products(id) ON DELETE CASCADE |
| `vendor_sku` | text | UNIQUE(store_id, vendor_id, vendor_sku) |
| `vendor_description` | text | |
| `confidence_score` | numeric(5,4) | 0.0 – 1.0 |
| `is_confirmed` | bool | NOT NULL DEFAULT false |
| `last_used_at` | timestamptz | |

#### 4.7 receipts
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `vendor_id` | uuid | REFERENCES vendors(id) |
| `status` | receipt_status | NOT NULL DEFAULT 'pending_ocr' |
| `ocr_provider` | text | 'veryfi' or 'nanonets' |
| `image_storage_path` | text | Supabase Storage path |
| `raw_ocr_json` | jsonb | Full OCR response |
| `total_amount` | numeric(10,2) | |
| `receipt_date` | date | |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.8 receipt_line_items
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `receipt_id` | uuid | NOT NULL REFERENCES receipts(id) ON DELETE CASCADE |
| `product_id` | uuid | REFERENCES products(id), null until matched |
| `raw_description` | text | NOT NULL |
| `raw_sku` | text | |
| `qty` | numeric(12,4) | NOT NULL DEFAULT 1 |
| `unit_cost` | numeric(10,4) | |
| `line_total` | numeric(10,2) | |
| `match_status` | match_status | NOT NULL DEFAULT 'unmatched' |
| `match_confidence` | numeric(5,4) | |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.9 inventory_transactions
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `product_id` | uuid | NOT NULL REFERENCES products(id) ON DELETE CASCADE |
| `receipt_id` | uuid | REFERENCES receipts(id), set when source is receipt |
| `transaction_type` | transaction_type | NOT NULL |
| `qty_delta` | numeric(12,4) | NOT NULL, positive = in, negative = out |
| `unit_cost` | numeric(10,4) | |
| `source` | text | 'receipt_approved', 'clover_webhook', 'manual' |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

#### 4.10 pos_sync_log
| Column | Type | Constraints |
|--------|------|-------------|
| `id` | uuid | PRIMARY KEY DEFAULT gen_random_uuid() |
| `store_id` | uuid | NOT NULL REFERENCES stores(id) ON DELETE CASCADE |
| `pos_provider` | text | NOT NULL, 'clover' or 'square' |
| `direction` | sync_direction | NOT NULL |
| `entity_type` | text | NOT NULL, 'inventory', 'product', 'order' |
| `entity_id` | text | POS-side ID |
| `status` | sync_status | NOT NULL DEFAULT 'pending' |
| `payload` | jsonb | Full request/response |
| `error_message` | text | |
| `created_at` | timestamptz | NOT NULL DEFAULT now() |

### Key Database Features

- **Auto-profile creation:** Trigger creates profile row when auth.users row is inserted
- **Auto-inventory update:** Trigger on `inventory_transactions` updates `inventory.qty_on_hand`
- **Row Level Security:** All tables use RLS; users see only their own store data
- **Helper function:** `my_store_ids()` returns store IDs owned by current user

---

## 5. TypeScript Types

### 5.1 Database Entity Types

```typescript
// types/database.ts — Generate with: supabase gen types typescript

export type ReceiptStatus = 'pending_ocr' | 'pending_review' | 'approved' | 'rejected';
export type MatchStatus = 'unmatched' | 'auto_matched' | 'confirmed' | 'skipped';
export type TransactionType = 'receipt_in' | 'pos_sale' | 'adjustment' | 'transfer_in' | 'transfer_out' | 'shrink';
export type SyncDirection = 'inbound' | 'outbound';
export type SyncStatus = 'success' | 'failed' | 'pending';

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

export interface Store {
  id: string;
  owner_id: string;
  name: string;
  timezone: string;
  pos_config: POSConfig | null;
  created_at: string;
}

export interface POSConfig {
  provider: 'clover' | 'square';
  merchant_id: string;
  access_token: string;
}

export interface Product {
  id: string;
  store_id: string;
  name: string;
  sku: string | null;
  upc: string | null;
  category: string | null;
  unit_cost: number | null;
  retail_price: number | null;
  unit_of_measure: string;
  reorder_point: number;
  reorder_qty: number;
  is_active: boolean;
  created_at: string;
}

export interface Inventory {
  id: string;
  store_id: string;
  product_id: string;
  qty_on_hand: number;
  qty_reserved: number;
  last_updated: string;
}

export interface Vendor {
  id: string;
  store_id: string;
  name: string;
  account_number: string | null;
  contact_email: string | null;
  created_at: string;
}

export interface VendorItemMapping {
  id: string;
  store_id: string;
  vendor_id: string;
  product_id: string;
  vendor_sku: string | null;
  vendor_description: string | null;
  confidence_score: number | null;
  is_confirmed: boolean;
  last_used_at: string | null;
}

export interface Receipt {
  id: string;
  store_id: string;
  vendor_id: string | null;
  status: ReceiptStatus;
  ocr_provider: string | null;
  image_storage_path: string | null;
  raw_ocr_json: Record<string, unknown> | null;
  total_amount: number | null;
  receipt_date: string | null;
  created_at: string;
}

export interface ReceiptLineItem {
  id: string;
  receipt_id: string;
  product_id: string | null;
  raw_description: string;
  raw_sku: string | null;
  qty: number;
  unit_cost: number | null;
  line_total: number | null;
  match_status: MatchStatus;
  match_confidence: number | null;
  created_at: string;
}

export interface InventoryTransaction {
  id: string;
  store_id: string;
  product_id: string;
  receipt_id: string | null;
  transaction_type: TransactionType;
  qty_delta: number;
  unit_cost: number | null;
  source: string | null;
  created_at: string;
}

export interface POSSyncLog {
  id: string;
  store_id: string;
  pos_provider: string;
  direction: SyncDirection;
  entity_type: string;
  entity_id: string | null;
  status: SyncStatus;
  payload: Record<string, unknown> | null;
  error_message: string | null;
  created_at: string;
}
```

### 5.2 Application Types

```typescript
// types/index.ts

import type { Product, Receipt, ReceiptLineItem, Vendor, Inventory } from './database';

// Extended types with relations
export interface ProductWithInventory extends Product {
  inventory: Inventory | null;
}

export interface ReceiptWithLineItems extends Receipt {
  line_items: ReceiptLineItemWithProduct[];
  vendor: Vendor | null;
}

export interface ReceiptLineItemWithProduct extends ReceiptLineItem {
  product: Product | null;
}

// OCR Types
export interface OCRLineItem {
  description: string;
  sku: string | null;
  quantity: number;
  unit_price: number | null;
  total: number | null;
}

export interface OCRResult {
  vendor_name: string | null;
  receipt_date: string | null;
  total_amount: number | null;
  line_items: OCRLineItem[];
  raw_response: Record<string, unknown>;
}

// AI Matching Types
export interface MatchCandidate {
  product_id: string;
  product_name: string;
  confidence: number;
  reasoning: string;
}

export interface MatchResult {
  line_item_id: string;
  raw_description: string;
  best_match: MatchCandidate | null;
  alternatives: MatchCandidate[];
  should_auto_apply: boolean;
}

// Form Types
export interface ReceiptUploadInput {
  file: File;
  vendor_id?: string;
}

export interface StockAdjustmentInput {
  product_id: string;
  qty_delta: number;
  reason: 'adjustment' | 'shrink' | 'transfer_in' | 'transfer_out';
  notes?: string;
}

export interface LineItemCorrectionInput {
  product_id: string;
  create_mapping: boolean;
}

// Dashboard Types
export interface KPIData {
  low_stock_count: number;
  pending_receipts_count: number;
  items_received_today: number;
  items_sold_today: number;
}

export interface ActivityItem {
  id: string;
  type: 'receipt_in' | 'pos_sale' | 'adjustment';
  product_name: string;
  qty_delta: number;
  created_at: string;
}
```

---

## 6. API Routes Specification

### 6.1 POST `/api/receipts/upload`

Upload a receipt image and begin processing.

**Request:**
```typescript
// Content-Type: multipart/form-data
interface UploadReceiptRequest {
  file: File;           // image/jpeg, image/png, application/pdf
  vendor_id?: string;   // Optional pre-selected vendor
}
```

**Response:**
```typescript
interface UploadReceiptResponse {
  receipt_id: string;
  status: 'pending_ocr';
  image_url: string;
}
```

**Status Codes:**
- `201` Created — Receipt created, OCR processing started
- `400` Bad Request — Invalid file type or missing file
- `401` Unauthorized — User not authenticated
- `413` Payload Too Large — File exceeds 10MB limit

**Side Effects:**
1. Upload image to Supabase Storage at `receipts/{store_id}/{receipt_id}.{ext}`
2. Create receipt row with status `pending_ocr`
3. Invoke `process-receipt` Edge Function asynchronously

---

### 6.2 POST `/api/receipts/[receiptId]/approve`

Approve a receipt and commit inventory transactions.

**Request:**
```typescript
interface ApproveReceiptRequest {
  // No body required — approves all confirmed/auto_matched line items
}
```

**Response:**
```typescript
interface ApproveReceiptResponse {
  receipt_id: string;
  status: 'approved';
  transactions_created: number;
  skipped_line_items: number;
}
```

**Status Codes:**
- `200` OK — Receipt approved
- `400` Bad Request — Receipt not in `pending_review` status
- `401` Unauthorized
- `404` Not Found — Receipt doesn't exist or user lacks access

**Side Effects:**
1. Update receipt status to `approved`
2. For each `auto_matched` or `confirmed` line item:
   - Insert `inventory_transaction` with type `receipt_in`
   - Trigger updates `inventory.qty_on_hand`
3. Trigger `sync-to-pos` Edge Function

---

### 6.3 PATCH `/api/receipts/[receiptId]/line-items/[lineItemId]`

Update a line item's product match (owner correction).

**Request:**
```typescript
interface UpdateLineItemRequest {
  product_id: string;
  create_mapping?: boolean;  // Default: true
}
```

**Response:**
```typescript
interface UpdateLineItemResponse {
  line_item_id: string;
  product_id: string;
  match_status: 'confirmed';
  mapping_created: boolean;
}
```

**Status Codes:**
- `200` OK — Line item updated
- `400` Bad Request — Invalid product_id
- `401` Unauthorized
- `404` Not Found

**Side Effects:**
1. Update `receipt_line_items.product_id` and set `match_status = 'confirmed'`
2. If `create_mapping = true`:
   - Upsert `vendor_item_mappings` with `is_confirmed = true`

---

### 6.4 POST `/api/clover/webhook`

Receive Clover webhook events (sales, inventory updates).

**Request:**
```typescript
// Headers: X-Clover-Signature (HMAC)
interface CloverWebhookPayload {
  type: string;           // 'orders.created', 'orders.updated', etc.
  merchant_id: string;
  object_id: string;
  timestamp: number;
}
```

**Response:**
```typescript
interface WebhookResponse {
  received: true;
}
```

**Status Codes:**
- `200` OK — Webhook received
- `401` Unauthorized — Invalid signature
- `404` Not Found — Unknown merchant_id

**Side Effects:**
1. Validate HMAC signature using Clover secret
2. Forward to `clover-webhook` Edge Function for processing
3. For order events: fetch order details, create `inventory_transactions` with type `pos_sale`

---

### 6.5 POST `/api/inventory/adjust`

Manual stock adjustment.

**Request:**
```typescript
interface AdjustInventoryRequest {
  product_id: string;
  qty_delta: number;        // Positive or negative
  reason: 'adjustment' | 'shrink' | 'transfer_in' | 'transfer_out';
  notes?: string;
}
```

**Response:**
```typescript
interface AdjustInventoryResponse {
  transaction_id: string;
  product_id: string;
  new_qty_on_hand: number;
}
```

**Status Codes:**
- `200` OK — Adjustment applied
- `400` Bad Request — Invalid reason or qty_delta
- `401` Unauthorized
- `404` Not Found — Product doesn't exist

**Side Effects:**
1. Insert `inventory_transaction` with specified type
2. Trigger updates `inventory.qty_on_hand`
3. Trigger `sync-to-pos` Edge Function

---

## 7. Supabase Edge Functions

### 7.1 `process-receipt`

**Trigger:** Invoked after receipt upload

**Input:**
```typescript
interface ProcessReceiptInput {
  receipt_id: string;
  image_storage_path: string;
  ocr_provider: 'veryfi' | 'nanonets';
}
```

**Output:**
```typescript
interface ProcessReceiptOutput {
  success: boolean;
  line_items_extracted: number;
  error?: string;
}
```

**Logic:**
1. Download image from Supabase Storage
2. Send to OCR provider (Veryfi or Nanonets)
3. Parse structured response
4. Update `receipts.raw_ocr_json`
5. Extract/create vendor if detected
6. Insert `receipt_line_items` rows with `match_status = 'unmatched'`
7. Invoke `match-line-items` function
8. Update receipt status to `pending_review`

---

### 7.2 `match-line-items`

**Trigger:** Invoked after OCR processing completes

**Input:**
```typescript
interface MatchLineItemsInput {
  receipt_id: string;
  store_id: string;
  vendor_id: string | null;
}
```

**Output:**
```typescript
interface MatchLineItemsOutput {
  success: boolean;
  matched: number;
  unmatched: number;
  auto_applied: number;
}
```

**Logic:**

The matching pipeline follows this priority order, stopping at the first successful match:

**Step 1: Clover POS Catalog (when connected)**
- Query POS catalog if store has active Clover connection
- Exact SKU match → confidence `0.98`
- Exact name match → confidence `0.95`
- Partial name match → confidence `0.80`

**Step 2: Internal Catalog Matching (mandatory fallback)**
- Always executed if Step 1 yields no match
- UPC match → confidence `0.98`
- SKU match → confidence `0.95`
- Exact name match (normalized) → confidence `0.90`
- Fuzzy name match (≥65% token overlap) → confidence `0.75-0.85`

**Step 3: Vendor Mappings**
- Check `vendor_item_mappings` for known associations
- Confirmed SKU match (`is_confirmed = true`) → confidence `1.0`
- Confirmed description match → confidence `0.95`
- Unconfirmed matches → stored confidence value

**Step 4: AI Matching (GPT-4o) - last resort only**
- Used only for items unresolved by Steps 1-3
- Prompt includes raw description, vendor context, product catalog
- Returns top 3 candidate matches with confidence scores

**Final Step:** Update `receipt_line_items` with `product_id`, `match_status`, `match_confidence`

**Key Thresholds:**

| Constant | Value | Purpose |
|----------|-------|---------|
| `AUTO_CONFIRM_THRESHOLD` | 0.85 | Matches ≥0.85 → `confirmed`, below → `auto_matched` |
| `FUZZY_MATCH_MIN_THRESHOLD` | 0.65 | Minimum token similarity for fuzzy matching |

**Match Status Definitions:**

| Status | Meaning |
|--------|---------|
| `unmatched` | No product association found |
| `auto_matched` | System found match, confidence < 0.85, needs review |
| `confirmed` | High-confidence match (≥0.85), auto-approved |
| `skipped` | User explicitly skipped item |

**Normalization for Internal Catalog Matching:**

The internal catalog matching (Step 2) uses text normalization:
- Lowercase conversion
- Punctuation removal
- Whitespace collapsing
- Token-based Jaccard similarity for fuzzy matching

---

### 7.3 `sync-to-pos`

**Trigger:** Invoked after inventory changes

**Input:**
```typescript
interface SyncToPOSInput {
  store_id: string;
  product_ids: string[];
  transaction_type: 'receipt_in' | 'adjustment';
}
```

**Output:**
```typescript
interface SyncToPOSOutput {
  success: boolean;
  synced: number;
  failed: number;
  errors: Array<{ product_id: string; error: string }>;
}
```

**Logic:**
1. Fetch store's POS config
2. For each product:
   - Get current `qty_on_hand` from inventory
   - Map product to POS item (via UPC or stored mapping)
   - Call Clover REST API to update stock quantity
3. Log results to `pos_sync_log`

---

### 7.4 `clover-webhook`

**Trigger:** Forwarded from `/api/clover/webhook`

**Input:**
```typescript
interface CloverWebhookInput {
  event_type: string;
  merchant_id: string;
  object_id: string;
  payload: Record<string, unknown>;
}
```

**Output:**
```typescript
interface CloverWebhookOutput {
  success: boolean;
  transactions_created: number;
}
```

**Logic:**
1. Identify store by `merchant_id`
2. For `orders.created` events:
   - Fetch full order details from Clover API
   - For each line item:
     - Map Clover item to local product (via UPC or item_id mapping)
     - Insert `inventory_transaction` with type `pos_sale`, negative `qty_delta`
3. Log to `pos_sync_log` with direction `inbound`

---

## 8. Component Specifications

### 8.1 ReceiptUploader

**File:** [`components/receipts/ReceiptUploader.tsx`](../components/receipts/ReceiptUploader.tsx)

```typescript
interface ReceiptUploaderProps {
  onUploadComplete: (receipt: Receipt) => void;
  onUploadError: (error: Error) => void;
  defaultVendorId?: string;
  maxFileSizeMB?: number;  // Default: 10
  acceptedFormats?: string[];  // Default: ['image/jpeg', 'image/png', 'application/pdf']
}
```

**Features:**
- Drag-and-drop zone with visual feedback
- File type validation
- Upload progress indicator
- Image preview before upload
- Vendor selection dropdown (optional)

---

### 8.2 LineItemReview

**File:** [`components/receipts/LineItemReview.tsx`](../components/receipts/LineItemReview.tsx)

```typescript
interface LineItemReviewProps {
  lineItem: ReceiptLineItemWithProduct;
  products: Product[];
  onConfirm: (productId: string, createMapping: boolean) => Promise<void>;
  onSkip: () => Promise<void>;
  isLoading?: boolean;
}
```

**Features:**
- Side-by-side view: raw OCR text vs matched product
- Product search/select dropdown
- Confidence badge display
- Confirm / Skip buttons
- Checkbox: "Remember this mapping"

---

### 8.3 MatchBadge

**File:** [`components/receipts/MatchBadge.tsx`](../components/receipts/MatchBadge.tsx)

```typescript
interface MatchBadgeProps {
  status: MatchStatus;
  confidence?: number;
  size?: 'sm' | 'md' | 'lg';
}
```

**Visual States:**
- `confirmed`: Green badge, checkmark icon
- `auto_matched`: Blue badge, percentage shown
- `unmatched`: Yellow/orange badge, "Needs Review"
- `skipped`: Gray badge, dash icon

---

### 8.4 ProductTable

**File:** [`components/inventory/ProductTable.tsx`](../components/inventory/ProductTable.tsx)

```typescript
interface ProductTableProps {
  products: ProductWithInventory[];
  onProductClick: (productId: string) => void;
  onAdjustStock: (productId: string) => void;
  isLoading?: boolean;
  sortBy?: 'name' | 'qty_on_hand' | 'category';
  sortOrder?: 'asc' | 'desc';
  onSortChange?: (sortBy: string, order: string) => void;
}
```

**Features:**
- Sortable columns (name, qty, category, last updated)
- Search/filter input
- Low stock indicator (red when qty ≤ reorder_point)
- Inline "Adjust" button per row
- Pagination controls

---

### 8.5 StockAdjustModal

**File:** [`components/inventory/StockAdjustModal.tsx`](../components/inventory/StockAdjustModal.tsx)

```typescript
interface StockAdjustModalProps {
  product: ProductWithInventory;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (adjustment: StockAdjustmentInput) => Promise<void>;
}
```

**Features:**
- Current quantity display
- +/- quantity input
- Reason selection dropdown (adjustment, shrink, transfer_in, transfer_out)
- Optional notes field
- Preview of new quantity
- Submit/Cancel buttons

---

### 8.6 KPICard

**File:** [`components/dashboard/KPICard.tsx`](../components/dashboard/KPICard.tsx)

```typescript
interface KPICardProps {
  label: string;
  value: number | string;
  trend?: {
    direction: 'up' | 'down' | 'neutral';
    percentage: number;
  };
  variant?: 'default' | 'success' | 'warning' | 'danger';
  icon?: React.ReactNode;
  href?: string;
}
```

**Features:**
- Large value display
- Trend arrow with percentage
- Color variants for different states
- Optional clickable link

---

### 8.7 RecentActivity

**File:** [`components/dashboard/RecentActivity.tsx`](../components/dashboard/RecentActivity.tsx)

```typescript
interface RecentActivityProps {
  storeId: string;
  limit?: number;  // Default: 10
  showProductLink?: boolean;
}
```

**Features:**
- Live feed using Supabase Realtime subscription
- Transaction type icons (receipt_in, pos_sale, adjustment)
- Relative timestamps ("2 min ago")
- Product name links
- Quantity changes with +/- indicators

---

## 9. Page Specifications

### 9.1 `/login`

**Route:** `app/(auth)/login/page.tsx`

**Data Requirements:** None (public page)

**Features:**
- Email/password login form
- "Forgot password" link
- Link to registration
- Redirect to dashboard on success

---

### 9.2 `/register`

**Route:** `app/(auth)/register/page.tsx`

**Data Requirements:** None (public page)

**Features:**
- Multi-step wizard:
  1. Email/password creation
  2. Store name and timezone
  3. Optional: POS connection setup
- Creates auth user, profile, and store

---

### 9.3 `/` (Dashboard Home)

**Route:** `app/(dashboard)/page.tsx`

**Data Requirements:**
```typescript
interface DashboardData {
  kpis: KPIData;
  recentActivity: ActivityItem[];
  pendingReceipts: Receipt[];
  lowStockProducts: ProductWithInventory[];
}
```

**Features:**
- KPI cards grid (low stock, pending receipts, received today, sold today)
- Recent activity feed (real-time)
- Quick action buttons (Upload Receipt, View Inventory)
- Alerts for items below reorder point

---

### 9.4 `/inventory`

**Route:** `app/(dashboard)/inventory/page.tsx`

**Data Requirements:**
```typescript
interface InventoryPageData {
  products: ProductWithInventory[];
  totalCount: number;
  categories: string[];
}
```

**Query Parameters:**
- `search`: string
- `category`: string
- `sort`: 'name' | 'qty_on_hand' | 'category' | 'last_updated'
- `order`: 'asc' | 'desc'
- `page`: number
- `limit`: number

**Features:**
- ProductTable component
- Category filter dropdown
- Search input
- "Add Product" button
- Export to CSV option

---

### 9.5 `/inventory/[productId]`

**Route:** `app/(dashboard)/inventory/[productId]/page.tsx`

**Data Requirements:**
```typescript
interface ProductDetailData {
  product: ProductWithInventory;
  transactions: InventoryTransaction[];
  vendorMappings: VendorItemMapping[];
}
```

**Features:**
- Product info display/edit form
- Current stock with adjust button
- Transaction history table
- Vendor mappings list
- Reorder settings (point, quantity)

---

### 9.6 `/receipts`

**Route:** `app/(dashboard)/receipts/page.tsx`

**Data Requirements:**
```typescript
interface ReceiptsPageData {
  receipts: Array<Receipt & { vendor: Vendor | null; line_item_count: number }>;
  totalCount: number;
}
```

**Query Parameters:**
- `status`: ReceiptStatus
- `vendor_id`: string
- `date_from`: string
- `date_to`: string
- `page`: number

**Features:**
- Receipt list with status badges
- Filter by status, vendor, date range
- "Upload Receipt" button
- Quick status summary cards

---

### 9.7 `/receipts/new`

**Route:** `app/(dashboard)/receipts/new/page.tsx`

**Data Requirements:**
```typescript
interface NewReceiptPageData {
  vendors: Vendor[];
}
```

**Features:**
- ReceiptUploader component
- Vendor pre-selection dropdown
- Instructions/tips for best results
- Redirect to receipt detail after upload

---

### 9.8 `/receipts/[receiptId]`

**Route:** `app/(dashboard)/receipts/[receiptId]/page.tsx`

**Data Requirements:**
```typescript
interface ReceiptDetailData {
  receipt: ReceiptWithLineItems;
  products: Product[];  // For matching dropdown
}
```

**Features:**
- Receipt image viewer
- Line items list with LineItemReview components
- Progress indicator (X of Y matched)
- Approve / Reject buttons
- OCR debug view (collapsible)

---

### 9.9 `/vendors`

**Route:** `app/(dashboard)/vendors/page.tsx`

**Data Requirements:**
```typescript
interface VendorsPageData {
  vendors: Array<Vendor & { receipt_count: number; mapping_count: number }>;
}
```

**Features:**
- Vendor list with stats
- "Add Vendor" button
- Search by name

---

### 9.10 `/vendors/[vendorId]`

**Route:** `app/(dashboard)/vendors/[vendorId]/page.tsx`

**Data Requirements:**
```typescript
interface VendorDetailData {
  vendor: Vendor;
  mappings: Array<VendorItemMapping & { product: Product }>;
  recentReceipts: Receipt[];
}
```

**Features:**
- Vendor info display/edit
- Item mappings table (vendor code → product)
- Recent receipts from this vendor
- Delete mapping option

---

### 9.11 `/settings`

**Route:** `app/(dashboard)/settings/page.tsx`

**Data Requirements:**
```typescript
interface SettingsPageData {
  store: Store;
  profile: Profile;
}
```

**Features:**
- Store name and timezone
- POS connection status and setup
  - Clover OAuth flow
  - Connection test button
- OCR provider selection
- Account settings (name, email, password)
- Danger zone (delete store)

---

## 10. Environment Variables

```bash
# .env.local

# ===================
# Supabase
# ===================
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
SUPABASE_SERVICE_ROLE_KEY=eyJ...  # Server-side only

# ===================
# OpenAI
# ===================
OPENAI_API_KEY=sk-...
OPENAI_MODEL=gpt-4o  # Optional, defaults to gpt-4o

# ===================
# OCR Provider (choose one)
# ===================
OCR_PROVIDER=veryfi  # 'veryfi' or 'nanonets'

# Veryfi
VERYFI_CLIENT_ID=...
VERYFI_CLIENT_SECRET=...
VERYFI_USERNAME=...
VERYFI_API_KEY=...

# Nanonets (alternative)
NANONETS_API_KEY=...
NANONETS_MODEL_ID=...

# ===================
# Clover POS
# ===================
CLOVER_APP_ID=...
CLOVER_APP_SECRET=...
CLOVER_WEBHOOK_SECRET=...  # For HMAC validation
CLOVER_API_BASE=https://api.clover.com/v3

# ===================
# Application
# ===================
NEXT_PUBLIC_APP_URL=http://localhost:3000  # Production: https://yourdomain.com

# ===================
# Optional
# ===================
LOG_LEVEL=debug  # 'debug' | 'info' | 'warn' | 'error'
```

### Edge Function Environment Variables

Set these in Supabase Dashboard → Edge Functions → Secrets:

```bash
OPENAI_API_KEY=sk-...
VERYFI_CLIENT_ID=...
VERYFI_CLIENT_SECRET=...
VERYFI_USERNAME=...
VERYFI_API_KEY=...
CLOVER_APP_SECRET=...
CLOVER_WEBHOOK_SECRET=...
```

---

## 11. Authentication Flow

### 11.1 Overview

Authentication uses **Supabase Auth** with email/password as the primary method. The flow leverages Next.js middleware for route protection and Server Components for session handling.

### 11.2 Auth Implementation Files

| File | Purpose |
|------|---------|
| [`lib/supabase/client.ts`](../lib/supabase/client.ts) | Browser-side Supabase client |
| [`lib/supabase/server.ts`](../lib/supabase/server.ts) | Server-side Supabase client with cookies |
| [`lib/supabase/middleware.ts`](../lib/supabase/middleware.ts) | Session refresh helper |
| [`middleware.ts`](../middleware.ts) | Route protection middleware |
| [`app/(auth)/callback/route.ts`](../app/(auth)/callback/route.ts) | OAuth callback handler |

### 11.3 Client-Side Supabase Client

```typescript
// lib/supabase/client.ts
import { createBrowserClient } from '@supabase/ssr';

export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
```

### 11.4 Server-Side Supabase Client

```typescript
// lib/supabase/server.ts
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export async function createClient() {
  const cookieStore = await cookies();
  
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        },
      },
    }
  );
}
```

### 11.5 Middleware

```typescript
// middleware.ts
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );
  
  const { data: { user } } = await supabase.auth.getUser();
  
  // Protected routes
  if (!user && request.nextUrl.pathname.startsWith('/(dashboard)')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  
  // Redirect logged-in users away from auth pages
  if (user && (request.nextUrl.pathname === '/login' || request.nextUrl.pathname === '/register')) {
    return NextResponse.redirect(new URL('/', request.url));
  }
  
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
```

### 11.6 Auth Flow Diagram

```mermaid
sequenceDiagram
    participant U as User
    participant B as Browser
    participant M as Middleware
    participant S as Supabase Auth
    participant DB as Database
    
    U->>B: Visit /login
    B->>M: Request /login
    M->>S: Check session
    S-->>M: No session
    M-->>B: Allow /login
    B-->>U: Show login form
    
    U->>B: Submit credentials
    B->>S: signInWithPassword
    S->>S: Validate credentials
    S-->>B: Session + JWT
    B->>B: Store session in cookies
    
    U->>B: Navigate to /inventory
    B->>M: Request /inventory
    M->>S: Verify session
    S-->>M: Valid session
    M-->>B: Allow access
    B->>DB: Fetch data with RLS
    DB-->>B: User's store data
    B-->>U: Show inventory page
```

### 11.7 Profile Auto-Creation

When a user signs up, a database trigger automatically creates their profile:

```sql
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE handle_new_user();
```

The store creation happens in the registration flow's second step, after the auth user is created.

---

## 12. Implementation Order

### Phase 1: Foundation

```
[ ] 1.1 Project setup
    - Initialize Next.js 14 with App Router
    - Configure TypeScript, Tailwind, ESLint
    - Install dependencies
    - Set up project structure

[ ] 1.2 Supabase setup
    - Create Supabase project
    - Run schema.sql in SQL editor
    - Configure environment variables
    - Generate TypeScript types

[ ] 1.3 Authentication
    - Implement Supabase auth clients (client.ts, server.ts)
    - Create middleware.ts for route protection
    - Build login page
    - Build registration page with store creation
    - Test auth flow end-to-end
```

### Phase 2: Core UI

```
[ ] 2.1 Layout and navigation
    - Root layout with providers
    - Dashboard layout (sidebar, header)
    - UI components (Button, Input, Badge, etc.)

[ ] 2.2 Dashboard home
    - KPICard component
    - RecentActivity component (without Realtime initially)
    - Dashboard page with mock data
    - Connect to real data

[ ] 2.3 Inventory pages
    - ProductTable component
    - Inventory list page
    - Product detail page
    - StockAdjustModal component
```

### Phase 3: Receipt Processing

```
[ ] 3.1 Receipt infrastructure
    - ReceiptUploader component
    - Upload API route
    - Supabase Storage configuration
    - Receipts list page

[ ] 3.2 OCR integration
    - Veryfi API wrapper (lib/ocr/veryfi.ts)
    - process-receipt Edge Function
    - Receipt detail page (basic)

[ ] 3.3 AI matching
    - OpenAI matching function (lib/openai/match.ts)
    - Prompt templates
    - match-line-items Edge Function
    - LineItemReview component
    - MatchBadge component

[ ] 3.4 Receipt approval flow
    - Approve API route
    - Inventory transaction creation
    - Receipt detail page (complete)
    - Line item correction API
    - Vendor mapping updates
```

### Phase 4: Vendors

```
[ ] 4.1 Vendor management
    - Vendors list page
    - Vendor detail page
    - Vendor CRUD operations
    - Mapping management UI
```

### Phase 5: POS Integration

```
[ ] 5.1 Clover integration
    - Clover API client (lib/pos/clover.ts)
    - OAuth flow for connecting Clover
    - Settings page POS section

[ ] 5.2 Outbound sync
    - sync-to-pos Edge Function
    - pos_sync_log logging
    - Sync status UI in settings

[ ] 5.3 Inbound webhooks
    - Clover webhook API route
    - clover-webhook Edge Function
    - POS sale transaction handling
```

### Phase 6: Real-time & Polish

```
[ ] 6.1 Real-time updates
    - RecentActivity with Supabase Realtime
    - Inventory page live updates
    - Receipt status live updates

[ ] 6.2 Manual inventory adjustments
    - Adjust API route
    - Full StockAdjustModal functionality
    - Transaction history display

[ ] 6.3 Settings and polish
    - Complete settings page
    - Error handling improvements
    - Loading states
    - Empty states
    - Toast notifications
```

### Phase 7: Testing & Deployment

```
[ ] 7.1 Testing
    - Unit tests for utility functions
    - Integration tests for API routes
    - E2E tests for critical flows

[ ] 7.2 Deployment
    - Vercel project setup
    - Environment variable configuration
    - Supabase production project
    - Domain configuration
```

---

## Appendix A: API Error Responses

All API routes return errors in this format:

```typescript
interface APIError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
}
```

Common error codes:
- `UNAUTHORIZED` — User not authenticated
- `FORBIDDEN` — User lacks permission
- `NOT_FOUND` — Resource doesn't exist
- `VALIDATION_ERROR` — Invalid request body
- `INTERNAL_ERROR` — Unexpected server error

---

## Appendix B: Confidence Score Guidelines

| Score Range | Status | Behavior |
|-------------|--------|----------|
| 1.0 | `confirmed` | From confirmed vendor mapping |
| 0.95 - 0.99 | `auto_matched` | Auto-apply, show in review for awareness |
| 0.85 - 0.94 | `auto_matched` | Show prominently in review |
| 0.50 - 0.84 | `unmatched` | Needs manual selection, show suggestions |
| < 0.50 | `unmatched` | No confident match, manual selection required |

---

## Appendix C: Unit of Measure Codes

| Code | Description |
|------|-------------|
| EA | Each (individual unit) |
| LB | Pound |
| OZ | Ounce |
| KG | Kilogram |
| G | Gram |
| CS | Case |
| PK | Pack |
| DZ | Dozen |
| GAL | Gallon |
| L | Liter |

---

*End of Technical Specification*
