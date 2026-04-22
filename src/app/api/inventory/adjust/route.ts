import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import { getActiveStoreId } from '@/lib/store-cookie';
import { z } from 'zod';
import type { Product, Inventory, InventoryTransaction, InventoryTransactionInsert, TransactionType } from '@/types/database';

const adjustInventorySchema = z.object({
  product_id: z.string().uuid(),
  store_id: z.string().uuid().optional(),
  qty_delta: z.number().refine((val) => val !== 0, {
    message: 'qty_delta cannot be zero',
  }),
  reason: z.enum(['adjustment', 'shrink', 'transfer_in', 'transfer_out']),
  notes: z.string().optional(),
});

/**
 * POST /api/inventory/adjust
 * Manual inventory adjustment
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    // 1. Validate user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Parse and validate request body
    const body = await request.json();
    const parsed = adjustInventorySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.errors },
        { status: 400 }
      );
    }

    const { product_id, store_id: requestStoreId, qty_delta, reason, notes } = parsed.data;

    // 3. Determine store ID (from request body or fallback to cookie)
    let storeId = requestStoreId;
    if (!storeId) {
      const cookieStore = await cookies();
      storeId = getActiveStoreId(cookieStore);
    }

    if (!storeId) {
      return NextResponse.json(
        { error: 'store_id is required' },
        { status: 400 }
      );
    }

    // 4. Verify user owns this store
    const store = await verifyStoreOwnership(supabase, storeId);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 5. Verify product exists and belongs to the specified store
    const { data: productData, error: productError } = await supabase
      .from('products')
      .select('id, store_id, name')
      .eq('id', product_id)
      .single();

    const product = productData as Pick<Product, 'id' | 'store_id' | 'name'> | null;

    if (productError || !product) {
      return NextResponse.json(
        { error: 'Product not found' },
        { status: 404 }
      );
    }

    if (product.store_id !== store.id) {
      return NextResponse.json(
        { error: 'Product does not belong to the specified store' },
        { status: 403 }
      );
    }

    // 5. Map reason to transaction_type
    const transactionType: TransactionType = reason;

    // 6. Build source string (include notes if provided)
    const source = notes ? `manual: ${notes}` : 'manual';

    // 7. Insert inventory_transaction
    const transaction: InventoryTransactionInsert = {
      store_id: store.id,
      product_id,
      receipt_id: null,
      transaction_type: transactionType,
      qty_delta,
      unit_cost: null, // Manual adjustments typically don't include cost
      source,
    };

    const { data: insertedTxnData, error: txnError } = await supabase
      .from('inventory_transactions')
      .insert(transaction as never)
      .select()
      .single();

    const insertedTxn = insertedTxnData as InventoryTransaction | null;

    if (txnError || !insertedTxn) {
      console.error('Error creating transaction:', txnError);
      return NextResponse.json(
        { error: 'Failed to create inventory transaction' },
        { status: 500 }
      );
    }

    // 8. Fetch updated inventory qty_on_hand
    // Note: The database trigger automatically updates inventory.qty_on_hand
    const { data: inventoryData } = await supabase
      .from('inventory')
      .select('qty_on_hand')
      .eq('store_id', store.id)
      .eq('product_id', product_id)
      .single();

    const inventory = inventoryData as Pick<Inventory, 'qty_on_hand'> | null;

    return NextResponse.json({
      transaction: insertedTxn,
      new_qty_on_hand: inventory?.qty_on_hand ?? qty_delta,
    });
  } catch (error) {
    console.error('Inventory adjustment error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
