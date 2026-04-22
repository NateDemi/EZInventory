x-- ============================================================
-- RetardDB — Supabase Schema
-- Drop into the SQL editor and run in one shot.
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ============================================================
-- 1. PROFILES  (mirrors auth.users, one row per user)
-- ============================================================
create table profiles (
  id           uuid primary key references auth.users on delete cascade,
  email        text not null,
  full_name    text,
  created_at   timestamptz not null default now()
);

-- Auto-create profile when a user signs up
create or replace function handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data->>'full_name'
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure handle_new_user();

-- ============================================================
-- 2. STORES  (multi-tenant root)
-- ============================================================
create table stores (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references profiles(id) on delete cascade,
  name        text not null,
  timezone    text not null default 'America/New_York',
  pos_config  jsonb,           -- { provider: "clover", merchant_id: "...", access_token: "..." }
  created_at  timestamptz not null default now()
);

-- ============================================================
-- 3. PRODUCTS  (master catalog per store)
-- ============================================================
create table products (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references stores(id) on delete cascade,
  name             text not null,
  sku              text,
  upc              text,
  category         text,
  unit_cost        numeric(10,4),
  retail_price     numeric(10,4),
  unit_of_measure  text not null default 'EA',  -- EA, LB, OZ, CS, etc.
  reorder_point    int  not null default 0,
  reorder_qty      int  not null default 0,
  is_active        bool not null default true,
  created_at       timestamptz not null default now(),
  unique (store_id, sku)
);

create index on products(store_id);
create index on products(store_id, upc);

-- ============================================================
-- 4. INVENTORY  (current stock per product)
-- ============================================================
create table inventory (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references stores(id) on delete cascade,
  product_id     uuid not null references products(id) on delete cascade,
  qty_on_hand    numeric(12,4) not null default 0,
  qty_reserved   numeric(12,4) not null default 0,   -- committed to open orders
  last_updated   timestamptz not null default now(),
  unique (store_id, product_id)
);

create index on inventory(store_id);

-- ============================================================
-- 5. VENDORS
-- ============================================================
create table vendors (
  id              uuid primary key default gen_random_uuid(),
  store_id        uuid not null references stores(id) on delete cascade,
  name            text not null,
  account_number  text,
  contact_email   text,
  created_at      timestamptz not null default now()
);

create index on vendors(store_id);

-- ============================================================
-- 6. VENDOR ITEM MAPPINGS  (the learning / matching table)
-- "BNLS CK BRST" from vendor 123 → product_id xyz
-- ============================================================
create table vendor_item_mappings (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null references stores(id) on delete cascade,
  vendor_id           uuid not null references vendors(id) on delete cascade,
  product_id          uuid not null references products(id) on delete cascade,
  vendor_sku          text,               -- code printed on supplier receipt
  vendor_description  text,               -- raw text from receipt
  confidence_score    numeric(5,4),       -- 0.0 – 1.0; auto-matched vs confirmed
  is_confirmed        bool not null default false,  -- owner explicitly approved
  last_used_at        timestamptz,
  unique (store_id, vendor_id, vendor_sku)
);

create index on vendor_item_mappings(store_id, vendor_id);
create index on vendor_item_mappings(store_id, product_id);

-- ============================================================
-- 7. RECEIPTS  (one row per scanned document)
-- ============================================================
create type receipt_status as enum (
  'pending_ocr',
  'pending_review',
  'approved',
  'rejected'
);

create table receipts (
  id                  uuid primary key default gen_random_uuid(),
  store_id            uuid not null references stores(id) on delete cascade,
  vendor_id           uuid references vendors(id),
  status              receipt_status not null default 'pending_ocr',
  ocr_provider        text,               -- 'veryfi' | 'nanonets'
  image_storage_path  text,               -- Supabase Storage path
  raw_ocr_json        jsonb,              -- full OCR response for debugging
  total_amount        numeric(10,2),
  receipt_date        date,
  created_at          timestamptz not null default now()
);

create index on receipts(store_id, status);
create index on receipts(store_id, vendor_id);

-- ============================================================
-- 8. RECEIPT LINE ITEMS  (one row per line on a receipt)
-- ============================================================
create type match_status as enum (
  'unmatched',
  'auto_matched',
  'confirmed',
  'skipped'
);

create table receipt_line_items (
  id                uuid primary key default gen_random_uuid(),
  receipt_id        uuid not null references receipts(id) on delete cascade,
  product_id        uuid references products(id),   -- null until matched
  raw_description   text not null,
  raw_sku           text,
  qty               numeric(12,4) not null default 1,
  unit_cost         numeric(10,4),
  line_total        numeric(10,2),
  match_status      match_status not null default 'unmatched',
  match_confidence  numeric(5,4),
  created_at        timestamptz not null default now()
);

create index on receipt_line_items(receipt_id);
create index on receipt_line_items(product_id);

-- ============================================================
-- 9. INVENTORY TRANSACTIONS  (immutable audit log)
-- ============================================================
create type transaction_type as enum (
  'receipt_in',       -- stock added from a supplier receipt
  'pos_sale',         -- stock deducted from a POS sale
  'adjustment',       -- manual correction
  'transfer_in',
  'transfer_out',
  'shrink'
);

create table inventory_transactions (
  id               uuid primary key default gen_random_uuid(),
  store_id         uuid not null references stores(id) on delete cascade,
  product_id       uuid not null references products(id) on delete cascade,
  receipt_id       uuid references receipts(id),   -- set when source is a receipt
  transaction_type transaction_type not null,
  qty_delta        numeric(12,4) not null,          -- positive = in, negative = out
  unit_cost        numeric(10,4),
  source           text,                            -- 'receipt_approved' | 'clover_webhook' | 'manual'
  created_at       timestamptz not null default now()
);

create index on inventory_transactions(store_id, product_id);
create index on inventory_transactions(store_id, created_at desc);

-- ============================================================
-- 10. POS SYNC LOG  (every push/pull to/from Clover, Square…)
-- ============================================================
create type sync_direction as enum ('inbound', 'outbound');
create type sync_status    as enum ('success', 'failed', 'pending');

create table pos_sync_log (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references stores(id) on delete cascade,
  pos_provider   text not null,           -- 'clover' | 'square'
  direction      sync_direction not null,
  entity_type    text not null,           -- 'inventory' | 'product' | 'order'
  entity_id      text,                    -- POS-side ID
  status         sync_status not null default 'pending',
  payload        jsonb,                   -- full request/response for debugging
  error_message  text,
  created_at     timestamptz not null default now()
);

create index on pos_sync_log(store_id, created_at desc);

-- ============================================================
-- 11. TRIGGER — keep inventory.qty_on_hand in sync
--     whenever an inventory_transaction is inserted
-- ============================================================
create or replace function apply_inventory_transaction()
returns trigger language plpgsql as $$
begin
  insert into inventory (store_id, product_id, qty_on_hand, last_updated)
  values (new.store_id, new.product_id, new.qty_delta, now())
  on conflict (store_id, product_id)
  do update set
    qty_on_hand  = inventory.qty_on_hand + excluded.qty_on_hand,
    last_updated = now();
  return new;
end;
$$;

create trigger trg_inventory_transaction
  after insert on inventory_transactions
  for each row execute procedure apply_inventory_transaction();

-- ============================================================
-- 12. ROW LEVEL SECURITY
--     Each store owner sees only their own data.
-- ============================================================

alter table stores                enable row level security;
alter table products              enable row level security;
alter table inventory             enable row level security;
alter table vendors               enable row level security;
alter table vendor_item_mappings  enable row level security;
alter table receipts              enable row level security;
alter table receipt_line_items    enable row level security;
alter table inventory_transactions enable row level security;
alter table pos_sync_log          enable row level security;
alter table profiles              enable row level security;

-- Helper: return the store_ids this user owns
create or replace function my_store_ids()
returns setof uuid language sql security definer stable as $$
  select id from stores where owner_id = auth.uid();
$$;

-- Stores
create policy "owner can manage stores"
  on stores for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Products
create policy "owner can manage products"
  on products for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Inventory
create policy "owner can manage inventory"
  on inventory for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Vendors
create policy "owner can manage vendors"
  on vendors for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Vendor item mappings
create policy "owner can manage mappings"
  on vendor_item_mappings for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Receipts
create policy "owner can manage receipts"
  on receipts for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Receipt line items (join through receipts)
create policy "owner can manage line items"
  on receipt_line_items for all
  using (
    receipt_id in (
      select id from receipts where store_id in (select my_store_ids())
    )
  );

-- Inventory transactions
create policy "owner can manage transactions"
  on inventory_transactions for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- POS sync log
create policy "owner can manage sync log"
  on pos_sync_log for all
  using (store_id in (select my_store_ids()))
  with check (store_id in (select my_store_ids()));

-- Profiles: user can only read/update their own row
create policy "user manages own profile"
  on profiles for all
  using (id = auth.uid())
  with check (id = auth.uid());