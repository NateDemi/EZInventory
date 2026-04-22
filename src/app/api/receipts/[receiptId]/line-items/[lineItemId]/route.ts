import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import { z } from 'zod';
import type { Receipt, ReceiptLineItem, Product, VendorItemMappingInsert, ReceiptLineItemUpdate } from '@/types/database';

interface RouteParams {
  params: Promise<{ receiptId: string; lineItemId: string }>;
}

/**
 * Schema for confirming a line item match
 * Accepts both snake_case (product_id) and camelCase (productId) for backward compatibility
 */
const confirmSchema = z.object({
  action: z.literal('confirm').optional(), // explicit action or inferred from product_id presence
  product_id: z.string().uuid().optional(),
  productId: z.string().uuid().optional(),
  create_mapping: z.boolean().optional(),
  createMapping: z.boolean().optional(),
}).refine(
  (data) => data.product_id || data.productId,
  { message: 'product_id or productId is required for confirm action' }
).transform((data) => ({
  action: 'confirm' as const,
  product_id: data.product_id || data.productId!,
  create_mapping: data.create_mapping ?? data.createMapping ?? true,
}));

/**
 * Schema for skipping a line item (no product assignment)
 */
const skipSchema = z.object({
  action: z.literal('skip'),
}).transform(() => ({
  action: 'skip' as const,
}));

/**
 * Combined schema that discriminates based on the action field
 */
const updateLineItemSchema = z.union([skipSchema, confirmSchema]);

type UpdateLineItemPayload = z.infer<typeof updateLineItemSchema>;

/**
 * PATCH /api/receipts/[receiptId]/line-items/[lineItemId]
 * 
 * Supports two actions:
 * 
 * 1. **Confirm** - Assign a product to the line item
 *    Payload: { product_id: string, create_mapping?: boolean }
 *    - Sets match_status = 'confirmed'
 *    - Sets product_id to the specified product
 *    - Optionally creates a vendor_item_mapping for future auto-matching
 * 
 * 2. **Skip** - Mark line item as skipped without assigning a product
 *    Payload: { action: 'skip' }
 *    - Sets match_status = 'skipped'
 *    - Does NOT modify product_id
 *    - Does NOT create vendor mappings
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { receiptId, lineItemId } = await params;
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
    const parsed = updateLineItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid request body', details: parsed.error.errors },
        { status: 400 }
      );
    }

    const payload: UpdateLineItemPayload = parsed.data;

    // 3. Fetch receipt
    const { data: receiptData, error: receiptError } = await supabase
      .from('receipts')
      .select('id, store_id, vendor_id')
      .eq('id', receiptId)
      .single();

    const receipt = receiptData as Pick<Receipt, 'id' | 'store_id' | 'vendor_id'> | null;

    if (receiptError || !receipt) {
      return NextResponse.json(
        { error: 'Receipt not found' },
        { status: 404 }
      );
    }

    // 4. Verify user owns the receipt's store
    const store = await verifyStoreOwnership(supabase, receipt.store_id);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 5. Fetch line item
    const { data: lineItemData, error: lineItemError } = await supabase
      .from('receipt_line_items')
      .select('id, receipt_id, raw_description, raw_sku')
      .eq('id', lineItemId)
      .eq('receipt_id', receiptId)
      .single();

    const lineItem = lineItemData as Pick<ReceiptLineItem, 'id' | 'receipt_id' | 'raw_description' | 'raw_sku'> | null;

    if (lineItemError || !lineItem) {
      return NextResponse.json(
        { error: 'Line item not found' },
        { status: 404 }
      );
    }

    // 6. Handle SKIP action
    if (payload.action === 'skip') {
      const lineItemUpdate: ReceiptLineItemUpdate = {
        match_status: 'skipped',
      };

      const { data: updatedLineItemData, error: updateError } = await supabase
        .from('receipt_line_items')
        .update(lineItemUpdate as never)
        .eq('id', lineItemId)
        .select()
        .single();

      const updatedLineItem = updatedLineItemData as ReceiptLineItem | null;

      if (updateError || !updatedLineItem) {
        console.error('Error updating line item:', updateError);
        return NextResponse.json(
          { error: 'Failed to update line item' },
          { status: 500 }
        );
      }

      return NextResponse.json({
        line_item: updatedLineItem,
        mapping_created: false,
      });
    }

    // 7. Handle CONFIRM action - verify product exists and belongs to user's store
    const { product_id, create_mapping } = payload;
    
    const { data: productData, error: productError } = await supabase
      .from('products')
      .select('id, store_id')
      .eq('id', product_id)
      .single();

    const product = productData as Pick<Product, 'id' | 'store_id'> | null;

    if (productError || !product) {
      return NextResponse.json(
        { error: 'Product not found' },
        { status: 404 }
      );
    }

    if (product.store_id !== store.id) {
      return NextResponse.json(
        { error: 'Product does not belong to your store' },
        { status: 400 }
      );
    }

    // 8. Update receipt_line_items with new product_id and set match_status = 'confirmed'
    const lineItemUpdate: ReceiptLineItemUpdate = {
      product_id,
      match_status: 'confirmed',
      match_confidence: 1.0, // Manual confirmation = 100% confidence
    };

    const { data: updatedLineItemData, error: updateError } = await supabase
      .from('receipt_line_items')
      .update(lineItemUpdate as never)
      .eq('id', lineItemId)
      .select()
      .single();

    const updatedLineItem = updatedLineItemData as ReceiptLineItem | null;

    if (updateError || !updatedLineItem) {
      console.error('Error updating line item:', updateError);
      return NextResponse.json(
        { error: 'Failed to update line item' },
        { status: 500 }
      );
    }

    // 9. Upsert vendor_item_mappings to learn this correction (only for confirms)
    let mappingCreated = false;
    if (create_mapping && receipt.vendor_id && (lineItem.raw_sku || lineItem.raw_description)) {
      const mapping: VendorItemMappingInsert = {
        store_id: store.id,
        vendor_id: receipt.vendor_id,
        product_id,
        vendor_sku: lineItem.raw_sku,
        vendor_description: lineItem.raw_description,
        confidence_score: 1.0,
        is_confirmed: true,
        last_used_at: new Date().toISOString(),
      };

      // Upsert: update if exists (by store_id, vendor_id, vendor_sku), insert otherwise
      const { error: mappingError } = await supabase
        .from('vendor_item_mappings')
        .upsert(mapping as never, {
          onConflict: 'store_id,vendor_id,vendor_sku',
        });

      if (mappingError) {
        console.error('Error upserting vendor mapping:', mappingError);
        // Non-critical: line item was updated, mapping just failed
      } else {
        mappingCreated = true;
      }
    }

    return NextResponse.json({
      line_item: updatedLineItem,
      mapping_created: mappingCreated,
    });
  } catch (error) {
    console.error('Line item update error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
