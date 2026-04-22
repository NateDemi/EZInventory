import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { verifyStoreOwnership } from '@/lib/supabase/queries';
import type { Receipt, ReceiptLineItem, InventoryTransactionInsert } from '@/types/database';

interface RouteParams {
  params: Promise<{ receiptId: string }>;
}

/**
 * POST /api/receipts/[receiptId]/approve
 * Approve receipt and apply inventory changes for confirmed/skipped line items
 */
export async function POST(
  request: NextRequest,
  { params }: RouteParams
) {
  try {
    const { receiptId } = await params;
    const supabase = await createClient();

    // 1. Validate user is authenticated
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      );
    }

    // 2. Fetch receipt
    const { data: receiptData, error: receiptError } = await supabase
      .from('receipts')
      .select('id, store_id, status')
      .eq('id', receiptId)
      .single();

    const receipt = receiptData as Pick<Receipt, 'id' | 'store_id' | 'status'> | null;

    if (receiptError || !receipt) {
      return NextResponse.json(
        { error: 'Receipt not found' },
        { status: 404 }
      );
    }

    // 3. Verify user owns the receipt's store
    const store = await verifyStoreOwnership(supabase, receipt.store_id);
    if (!store) {
      return NextResponse.json(
        { error: 'Forbidden: You do not own this store' },
        { status: 403 }
      );
    }

    // 4. Verify receipt is in reviewable status
    if (receipt.status !== 'pending_review' && receipt.status !== 'pending_ocr') {
      return NextResponse.json(
        { error: `Cannot approve receipt with status '${receipt.status}'` },
        { status: 400 }
      );
    }

    // 5. Fetch all line items for this receipt
    const { data: lineItemsData, error: lineItemsError } = await supabase
      .from('receipt_line_items')
      .select('id, product_id, qty, unit_cost, match_status')
      .eq('receipt_id', receiptId);

    const lineItems = (lineItemsData || []) as Pick<ReceiptLineItem, 'id' | 'product_id' | 'qty' | 'unit_cost' | 'match_status'>[];

    if (lineItemsError) {
      console.error('Error fetching line items:', lineItemsError);
      return NextResponse.json(
        { error: 'Failed to fetch line items' },
        { status: 500 }
      );
    }

    // 6. Verify all line items have match_status = 'confirmed' or 'skipped' or 'auto_matched'
    const unmatchedItems = lineItems.filter(
      (item) => item.match_status !== 'confirmed' && item.match_status !== 'skipped' && item.match_status !== 'auto_matched'
    );

    if (unmatchedItems.length > 0) {
      return NextResponse.json(
        {
          error: 'All line items must be confirmed, auto_matched, or skipped before approval',
          unmatched_count: unmatchedItems.length,
        },
        { status: 400 }
      );
    }

    // 7. Update receipt status to 'approved'
    const { error: updateError } = await supabase
      .from('receipts')
      .update({ status: 'approved' } as never)
      .eq('id', receiptId);

    if (updateError) {
      console.error('Error updating receipt status:', updateError);
      return NextResponse.json(
        { error: 'Failed to update receipt status' },
        { status: 500 }
      );
    }

    // 8. For each confirmed/auto_matched line item with a product_id, create inventory transaction
    const confirmedItems = lineItems.filter(
      (item): item is typeof item & { product_id: string } =>
        (item.match_status === 'confirmed' || item.match_status === 'auto_matched') &&
        item.product_id !== null
    );

    const transactions: InventoryTransactionInsert[] = confirmedItems.map((item) => ({
      store_id: store.id,
      product_id: item.product_id,
      receipt_id: receiptId,
      transaction_type: 'receipt_in' as const,
      qty_delta: item.qty,
      unit_cost: item.unit_cost,
      source: 'receipt_approved',
    }));

    let transactionsCreated = 0;
    if (transactions.length > 0) {
      const { data: insertedTxns, error: txnError } = await supabase
        .from('inventory_transactions')
        .insert(transactions as never)
        .select('id');

      if (txnError) {
        console.error('Error creating transactions:', txnError);
        // Rollback receipt status on failure
        await supabase
          .from('receipts')
          .update({ status: 'pending_review' } as never)
          .eq('id', receiptId);

        return NextResponse.json(
          { error: 'Failed to create inventory transactions' },
          { status: 500 }
        );
      }

      transactionsCreated = (insertedTxns as { id: string }[] | null)?.length || 0;
    }

    return NextResponse.json({
      success: true,
      transactions_created: transactionsCreated,
    });
  } catch (error) {
    console.error('Receipt approval error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
