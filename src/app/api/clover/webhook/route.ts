import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import crypto from 'crypto';
import type { Store, Product, InventoryTransactionInsert, PosSyncLogInsert, PosConfig } from '@/types/database';

// Clover webhook payload types
interface CloverWebhookPayload {
  type: string; // e.g., 'orders.created', 'orders.updated'
  merchantId: string;
  objectId: string; // Order ID
  ts: number; // Timestamp
  appId?: string;
}

interface CloverOrderLineItem {
  id: string;
  item?: {
    id: string;
    name: string;
    sku?: string;
  };
  unitQty?: number;
  price?: number;
}

interface CloverOrder {
  id: string;
  lineItems?: {
    elements?: CloverOrderLineItem[];
  };
  total?: number;
  createdTime?: number;
}

/**
 * Verify Clover HMAC signature
 */
function verifyCloverSignature(
  payload: string,
  signature: string | null,
  secret: string
): boolean {
  if (!signature) return false;

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('hex');

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

/**
 * Get Clover API base URL based on environment
 */
function getCloverBaseUrl(environment: 'sandbox' | 'production'): string {
  return environment === 'sandbox'
    ? 'https://sandbox.dev.clover.com'
    : 'https://api.clover.com';
}

/**
 * Fetch order details from Clover API
 */
async function fetchCloverOrder(
  merchantId: string,
  orderId: string,
  apiKey: string,
  environment: 'sandbox' | 'production'
): Promise<CloverOrder | null> {
  try {
    const baseUrl = getCloverBaseUrl(environment);
    const response = await fetch(
      `${baseUrl}/v3/merchants/${merchantId}/orders/${orderId}?expand=lineItems`,
      {
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
        },
      }
    );

    if (!response.ok) {
      console.error('Clover API error:', response.status, await response.text());
      return null;
    }

    return await response.json();
  } catch (error) {
    console.error('Error fetching Clover order:', error);
    return null;
  }
}

/**
 * POST /api/clover/webhook
 * Receive Clover POS webhooks for order events
 */
export async function POST(request: NextRequest) {
  const supabase = createAdminClient();
  let storeId: string | null = null;
  let logPayload: Record<string, unknown> = {};

  try {
    const rawPayload = await request.text();
    const payload: CloverWebhookPayload = JSON.parse(rawPayload);
    logPayload = { ...payload };

    // 1. Validate HMAC signature from Clover headers
    const signature = request.headers.get('x-clover-signature');
    const cloverSecret = process.env.CLOVER_WEBHOOK_SECRET;

    if (cloverSecret && !verifyCloverSignature(rawPayload, signature, cloverSecret)) {
      console.error('Invalid Clover webhook signature');
      return NextResponse.json(
        { error: 'Invalid signature' },
        { status: 401 }
      );
    }

    // 2. Find store by merchant_id in pos_config
    const { data: storesData, error: storeError } = await supabase
      .from('stores')
      .select('id, pos_config')
      .not('pos_config', 'is', null);

    const stores = (storesData || []) as Pick<Store, 'id' | 'pos_config'>[];

    if (storeError) {
      console.error('Error fetching stores:', storeError);
      return NextResponse.json(
        { error: 'Internal error' },
        { status: 500 }
      );
    }

    // Find the store with matching merchant_id
    const store = stores.find((s) => {
      const config = s.pos_config as PosConfig | null;
      return config?.provider === 'clover' && config?.merchant_id === payload.merchantId;
    });

    if (!store) {
      console.error('No store found for merchant:', payload.merchantId);
      return NextResponse.json(
        { error: 'Unknown merchant' },
        { status: 404 }
      );
    }

    storeId = store.id;
    const posConfig = store.pos_config as PosConfig;

    // 3. Only process order events
    if (!payload.type.startsWith('orders.')) {
      // Log non-order events but don't process
      const syncLog: PosSyncLogInsert = {
        store_id: storeId,
        pos_provider: 'clover',
        direction: 'inbound',
        entity_type: payload.type.split('.')[0] || 'unknown',
        entity_id: payload.objectId,
        status: 'success',
        payload: logPayload,
      };

      await supabase.from('pos_sync_log').insert(syncLog as never);

      return NextResponse.json({ received: true });
    }

    // 4. Fetch order details from Clover
    const order = await fetchCloverOrder(
      payload.merchantId,
      payload.objectId,
      posConfig.api_key,
      posConfig.environment
    );

    if (!order) {
      const syncLog: PosSyncLogInsert = {
        store_id: storeId,
        pos_provider: 'clover',
        direction: 'inbound',
        entity_type: 'order',
        entity_id: payload.objectId,
        status: 'failed',
        payload: logPayload,
        error_message: 'Failed to fetch order details from Clover',
      };

      await supabase.from('pos_sync_log').insert(syncLog as never);

      return NextResponse.json({ received: true });
    }

    logPayload.order = order;

    // 5. Parse order items and create inventory transactions
    const lineItems = order.lineItems?.elements || [];
    const transactions: InventoryTransactionInsert[] = [];
    const unmatchedItems: string[] = [];

    for (const lineItem of lineItems) {
      if (!lineItem.item?.sku && !lineItem.item?.id) continue;

      // Try to find product by SKU or UPC
      const { data: productsData } = await supabase
        .from('products')
        .select('id')
        .eq('store_id', storeId)
        .eq('is_active', true)
        .or(`sku.eq.${lineItem.item?.sku || ''},upc.eq.${lineItem.item?.sku || ''}`)
        .limit(1);

      const products = (productsData || []) as Pick<Product, 'id'>[];

      if (products.length > 0) {
        // Calculate quantity (Clover unitQty is in 1000ths)
        const qty = lineItem.unitQty ? lineItem.unitQty / 1000 : 1;

        transactions.push({
          store_id: storeId,
          product_id: products[0].id,
          receipt_id: null,
          transaction_type: 'pos_sale',
          qty_delta: -qty, // Negative for sales (stock going out)
          unit_cost: lineItem.price ? lineItem.price / 100 : null, // Clover prices in cents
          source: `clover_webhook:${payload.objectId}`,
        });
      } else {
        unmatchedItems.push(lineItem.item?.name || lineItem.id);
      }
    }

    // 6. Insert inventory transactions
    let transactionsCreated = 0;
    if (transactions.length > 0) {
      const { data: insertedTxns, error: txnError } = await supabase
        .from('inventory_transactions')
        .insert(transactions as never)
        .select('id');

      if (txnError) {
        console.error('Error creating transactions:', txnError);
      } else {
        transactionsCreated = (insertedTxns as { id: string }[] | null)?.length || 0;
      }
    }

    // 7. Log to pos_sync_log
    const syncLog: PosSyncLogInsert = {
      store_id: storeId,
      pos_provider: 'clover',
      direction: 'inbound',
      entity_type: 'order',
      entity_id: payload.objectId,
      status: transactionsCreated > 0 || transactions.length === 0 ? 'success' : 'failed',
      payload: {
        ...logPayload,
        transactions_created: transactionsCreated,
        unmatched_items: unmatchedItems,
      },
      error_message: unmatchedItems.length > 0
        ? `Could not match items: ${unmatchedItems.join(', ')}`
        : null,
    };

    await supabase.from('pos_sync_log').insert(syncLog as never);

    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('Clover webhook error:', error);

    // Log failure if we know the store
    if (storeId) {
      const syncLog: PosSyncLogInsert = {
        store_id: storeId,
        pos_provider: 'clover',
        direction: 'inbound',
        entity_type: 'order',
        entity_id: null,
        status: 'failed',
        payload: logPayload,
        error_message: error instanceof Error ? error.message : 'Unknown error',
      };

      await supabase.from('pos_sync_log').insert(syncLog as never);
    }

    // Still return 200 to acknowledge receipt (Clover expects this)
    return NextResponse.json({ received: true });
  }
}
