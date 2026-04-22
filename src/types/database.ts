/**
 * Inventory Tracker Database Types
 * Generated from schema.sql - DO NOT EDIT MANUALLY
 *
 * Type conventions:
 * - uuid → string
 * - numeric/int → number
 * - timestamptz → string (ISO 8601)
 * - date → string (YYYY-MM-DD)
 * - jsonb → typed objects or Record<string, unknown>
 * - Nullable columns include `| null`
 */

// ============================================================
// ENUM TYPES
// ============================================================

/** Receipt processing workflow status */
export type ReceiptStatus = 'pending_ocr' | 'pending_review' | 'approved' | 'rejected';

/** Line item matching status */
export type MatchStatus = 'unmatched' | 'auto_matched' | 'confirmed' | 'skipped';

/** Inventory transaction types */
export type TransactionType =
  | 'receipt_in'
  | 'pos_sale'
  | 'adjustment'
  | 'transfer_in'
  | 'transfer_out'
  | 'shrink';

/** POS sync direction */
export type SyncDirection = 'inbound' | 'outbound';

/** POS sync status */
export type SyncStatus = 'success' | 'failed' | 'pending';

// ============================================================
// UTILITY TYPES (JSONB fields)
// ============================================================

/** POS configuration stored in stores.pos_config */
export interface PosConfig {
  provider: 'clover' | 'square';
  merchant_id: string;
  api_key: string;  // Clover API access token
  environment: 'sandbox' | 'production';
  connected_at: string;  // ISO timestamp
}

/** Raw OCR line item from OCR provider response */
export interface OcrLineItem {
  description: string;
  sku: string | null;
  quantity: number;
  unit_price: number | null;
  total: number | null;
}

/** Full OCR response structure */
export interface OcrResult {
  vendor_name: string | null;
  receipt_date: string | null;
  total_amount: number | null;
  line_items: OcrLineItem[];
  raw_response: Record<string, unknown>;
}

/** AI matching candidate result */
export interface MatchCandidate {
  product_id: string;
  product_name: string;
  confidence: number;
  reasoning: string;
}

/** AI matching result for a line item */
export interface MatchResult {
  line_item_id: string;
  raw_description: string;
  best_match: MatchCandidate | null;
  alternatives: MatchCandidate[];
  should_auto_apply: boolean;
}

// ============================================================
// TABLE TYPES: ROW (full database row)
// ============================================================

/** profiles table - mirrors auth.users */
export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  created_at: string;
}

/** stores table - multi-tenant root */
export interface Store {
  id: string;
  owner_id: string;
  name: string;
  timezone: string;
  pos_config: PosConfig | null;
  created_at: string;
}

/** products table - master catalog per store */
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

/** inventory table - current stock per product */
export interface Inventory {
  id: string;
  store_id: string;
  product_id: string;
  qty_on_hand: number;
  qty_reserved: number;
  last_updated: string;
}

/** vendors table */
export interface Vendor {
  id: string;
  store_id: string;
  name: string;
  account_number: string | null;
  contact_email: string | null;
  created_at: string;
}

/** vendor_item_mappings table - learning/matching table */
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

/** receipts table - one row per scanned document */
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

/** receipt_line_items table - one row per line on a receipt */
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

/** inventory_transactions table - immutable audit log */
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

/** pos_sync_log table - every push/pull to/from POS */
export interface PosSyncLog {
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

// ============================================================
// TABLE TYPES: INSERT (for creating new records)
// Omit auto-generated fields: id, created_at, last_updated
// ============================================================

/** Insert type for profiles (id comes from auth.users) */
export interface ProfileInsert {
  id: string; // Required - references auth.users
  email: string;
  full_name?: string | null;
}

/** Insert type for stores */
export interface StoreInsert {
  owner_id: string;
  name: string;
  timezone?: string;
  pos_config?: PosConfig | null;
}

/** Insert type for products */
export interface ProductInsert {
  store_id: string;
  name: string;
  sku?: string | null;
  upc?: string | null;
  category?: string | null;
  unit_cost?: number | null;
  retail_price?: number | null;
  unit_of_measure?: string;
  reorder_point?: number;
  reorder_qty?: number;
  is_active?: boolean;
}

/** Insert type for inventory */
export interface InventoryInsert {
  store_id: string;
  product_id: string;
  qty_on_hand?: number;
  qty_reserved?: number;
}

/** Insert type for vendors */
export interface VendorInsert {
  store_id: string;
  name: string;
  account_number?: string | null;
  contact_email?: string | null;
}

/** Insert type for vendor_item_mappings */
export interface VendorItemMappingInsert {
  store_id: string;
  vendor_id: string;
  product_id: string;
  vendor_sku?: string | null;
  vendor_description?: string | null;
  confidence_score?: number | null;
  is_confirmed?: boolean;
  last_used_at?: string | null;
}

/** Insert type for receipts */
export interface ReceiptInsert {
  store_id: string;
  vendor_id?: string | null;
  status?: ReceiptStatus;
  ocr_provider?: string | null;
  image_storage_path?: string | null;
  raw_ocr_json?: Record<string, unknown> | null;
  total_amount?: number | null;
  receipt_date?: string | null;
}

/** Insert type for receipt_line_items */
export interface ReceiptLineItemInsert {
  receipt_id: string;
  product_id?: string | null;
  raw_description: string;
  raw_sku?: string | null;
  qty?: number;
  unit_cost?: number | null;
  line_total?: number | null;
  match_status?: MatchStatus;
  match_confidence?: number | null;
}

/** Insert type for inventory_transactions */
export interface InventoryTransactionInsert {
  store_id: string;
  product_id: string;
  receipt_id?: string | null;
  transaction_type: TransactionType;
  qty_delta: number;
  unit_cost?: number | null;
  source?: string | null;
}

/** Insert type for pos_sync_log */
export interface PosSyncLogInsert {
  store_id: string;
  pos_provider: string;
  direction: SyncDirection;
  entity_type: string;
  entity_id?: string | null;
  status?: SyncStatus;
  payload?: Record<string, unknown> | null;
  error_message?: string | null;
}

// ============================================================
// TABLE TYPES: UPDATE (for partial updates)
// All fields optional except id
// ============================================================

/** Update type for profiles */
export interface ProfileUpdate {
  id?: string;
  email?: string;
  full_name?: string | null;
}

/** Update type for stores */
export interface StoreUpdate {
  id?: string;
  owner_id?: string;
  name?: string;
  timezone?: string;
  pos_config?: PosConfig | null;
}

/** Update type for products */
export interface ProductUpdate {
  id?: string;
  store_id?: string;
  name?: string;
  sku?: string | null;
  upc?: string | null;
  category?: string | null;
  unit_cost?: number | null;
  retail_price?: number | null;
  unit_of_measure?: string;
  reorder_point?: number;
  reorder_qty?: number;
  is_active?: boolean;
}

/** Update type for inventory */
export interface InventoryUpdate {
  id?: string;
  store_id?: string;
  product_id?: string;
  qty_on_hand?: number;
  qty_reserved?: number;
  last_updated?: string;
}

/** Update type for vendors */
export interface VendorUpdate {
  id?: string;
  store_id?: string;
  name?: string;
  account_number?: string | null;
  contact_email?: string | null;
}

/** Update type for vendor_item_mappings */
export interface VendorItemMappingUpdate {
  id?: string;
  store_id?: string;
  vendor_id?: string;
  product_id?: string;
  vendor_sku?: string | null;
  vendor_description?: string | null;
  confidence_score?: number | null;
  is_confirmed?: boolean;
  last_used_at?: string | null;
}

/** Update type for receipts */
export interface ReceiptUpdate {
  id?: string;
  store_id?: string;
  vendor_id?: string | null;
  status?: ReceiptStatus;
  ocr_provider?: string | null;
  image_storage_path?: string | null;
  raw_ocr_json?: Record<string, unknown> | null;
  total_amount?: number | null;
  receipt_date?: string | null;
}

/** Update type for receipt_line_items */
export interface ReceiptLineItemUpdate {
  id?: string;
  receipt_id?: string;
  product_id?: string | null;
  raw_description?: string;
  raw_sku?: string | null;
  qty?: number;
  unit_cost?: number | null;
  line_total?: number | null;
  match_status?: MatchStatus;
  match_confidence?: number | null;
}

/** Update type for inventory_transactions (generally immutable, but typed for completeness) */
export interface InventoryTransactionUpdate {
  id?: string;
  store_id?: string;
  product_id?: string;
  receipt_id?: string | null;
  transaction_type?: TransactionType;
  qty_delta?: number;
  unit_cost?: number | null;
  source?: string | null;
}

/** Update type for pos_sync_log */
export interface PosSyncLogUpdate {
  id?: string;
  store_id?: string;
  pos_provider?: string;
  direction?: SyncDirection;
  entity_type?: string;
  entity_id?: string | null;
  status?: SyncStatus;
  payload?: Record<string, unknown> | null;
  error_message?: string | null;
}

// ============================================================
// SUPABASE DATABASE TYPE
// ============================================================

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: ProfileInsert;
        Update: ProfileUpdate;
      };
      stores: {
        Row: Store;
        Insert: StoreInsert;
        Update: StoreUpdate;
      };
      products: {
        Row: Product;
        Insert: ProductInsert;
        Update: ProductUpdate;
      };
      inventory: {
        Row: Inventory;
        Insert: InventoryInsert;
        Update: InventoryUpdate;
      };
      vendors: {
        Row: Vendor;
        Insert: VendorInsert;
        Update: VendorUpdate;
      };
      vendor_item_mappings: {
        Row: VendorItemMapping;
        Insert: VendorItemMappingInsert;
        Update: VendorItemMappingUpdate;
      };
      receipts: {
        Row: Receipt;
        Insert: ReceiptInsert;
        Update: ReceiptUpdate;
      };
      receipt_line_items: {
        Row: ReceiptLineItem;
        Insert: ReceiptLineItemInsert;
        Update: ReceiptLineItemUpdate;
      };
      inventory_transactions: {
        Row: InventoryTransaction;
        Insert: InventoryTransactionInsert;
        Update: InventoryTransactionUpdate;
      };
      pos_sync_log: {
        Row: PosSyncLog;
        Insert: PosSyncLogInsert;
        Update: PosSyncLogUpdate;
      };
    };
    Enums: {
      receipt_status: ReceiptStatus;
      match_status: MatchStatus;
      transaction_type: TransactionType;
      sync_direction: SyncDirection;
      sync_status: SyncStatus;
    };
  };
};

// ============================================================
// FORM TYPES (API request bodies)
// ============================================================

/** Receipt upload form data */
export interface ReceiptUploadForm {
  file: File;
  vendor_id?: string;
  store_id: string;
}

/** Inventory adjustment form */
export interface InventoryAdjustmentForm {
  store_id: string;
  product_id: string;
  qty_delta: number;
  reason: 'adjustment' | 'shrink' | 'transfer_in' | 'transfer_out';
  notes?: string;
}

/** Line item correction form (for manual matching/editing) */
export interface LineItemCorrection {
  line_item_id: string;
  product_id: string | null;
  match_status: MatchStatus;
  qty?: number;
  unit_cost?: number | null;
}

// ============================================================
// HELPER TYPE ALIASES
// ============================================================

/** Type-safe table names */
export type TableName = keyof Database['public']['Tables'];

/** Type-safe enum names */
export type EnumName = keyof Database['public']['Enums'];

/** Get Row type for a table */
export type TableRow<T extends TableName> = Database['public']['Tables'][T]['Row'];

/** Get Insert type for a table */
export type TableInsert<T extends TableName> = Database['public']['Tables'][T]['Insert'];

/** Get Update type for a table */
export type TableUpdate<T extends TableName> = Database['public']['Tables'][T]['Update'];
