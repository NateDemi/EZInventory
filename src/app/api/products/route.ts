import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import { getActiveStoreId } from '@/lib/store-cookie';
import { z } from 'zod';
import type { Product, ProductInsert, InventoryTransactionInsert } from '@/types/database';

const createProductSchema = z.object({
  store_id: z.string().uuid().optional(), // fallback to cookie if not provided
  name: z.string().min(1, 'Product name is required'),
  sku: z.string().nullable().optional(),
  upc: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  unit_cost: z.number().nonnegative().nullable().optional(),
  retail_price: z.number().nonnegative().nullable().optional(),
  unit_of_measure: z.string().optional().default('EA'),
  reorder_point: z.number().int().nonnegative().optional().default(0),
  reorder_qty: z.number().int().nonnegative().optional().default(0),
  initial_qty: z.number().nonnegative().optional(), // for creating initial inventory
});

/**
 * POST /api/products
 * Manual product creation independent of POS sync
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
    const parsed = createProductSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.errors },
        { status: 400 }
      );
    }

    // 3. Determine store ID (from request body or fallback to cookie)
    let storeId = parsed.data.store_id;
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

    // 5. Build product insert object
    const productInsert: ProductInsert = {
      store_id: storeId,
      name: parsed.data.name,
      sku: parsed.data.sku ?? null,
      upc: parsed.data.upc ?? null,
      category: parsed.data.category ?? null,
      unit_cost: parsed.data.unit_cost ?? null,
      retail_price: parsed.data.retail_price ?? null,
      unit_of_measure: parsed.data.unit_of_measure,
      reorder_point: parsed.data.reorder_point,
      reorder_qty: parsed.data.reorder_qty,
    };

    // 6. Insert product into products table
    const { data: productData, error: productError } = await supabase
      .from('products')
      .insert(productInsert as never)
      .select()
      .single();

    if (productError) {
      // Check for unique constraint violation (duplicate SKU)
      if (productError.code === '23505') {
        return NextResponse.json(
          { error: 'A product with this SKU already exists', details: productError.message },
          { status: 409 }
        );
      }
      console.error('Error creating product:', productError);
      return NextResponse.json(
        { error: 'Failed to create product', details: productError.message },
        { status: 500 }
      );
    }

    const product = productData as Product;

    // 7. If initial_qty is provided and > 0, create an inventory transaction
    if (parsed.data.initial_qty && parsed.data.initial_qty > 0) {
      const transactionInsert: InventoryTransactionInsert = {
        store_id: storeId,
        product_id: product.id,
        qty_delta: parsed.data.initial_qty,
        transaction_type: 'adjustment',
        source: 'manual',
      };

      const { error: txnError } = await supabase
        .from('inventory_transactions')
        .insert({
          ...transactionInsert,
          receipt_id: null,
          unit_cost: parsed.data.unit_cost ?? null,
        } as never);

      if (txnError) {
        console.error('Error creating initial inventory transaction:', txnError);
        // Product was created successfully, but initial inventory failed
        // We don't return an error, but log it
      }
    }

    // 8. Return the created product with 201 status
    return NextResponse.json(
      { product },
      { status: 201 }
    );
  } catch (error) {
    console.error('Product creation error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
