'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Card, Button, Badge, Spinner } from '@/components/ui';
import { LineItemReview } from '@/components/receipts/LineItemReview';
import { createClient } from '@/lib/supabase/client';
import type { Receipt, ReceiptLineItem, Product, MatchStatus, ReceiptStatus } from '@/types/database';

interface ReceiptReviewClientProps {
  receipt: Receipt;
  lineItems: Array<ReceiptLineItem & { product: { id: string; name: string; sku: string | null } | null }>;
  products: Product[];
}

export function ReceiptReviewClient({ receipt: initialReceipt, lineItems: initialLineItems, products }: ReceiptReviewClientProps) {
  const [receipt, setReceipt] = useState(initialReceipt);
  const [items, setItems] = useState(initialLineItems);
  const [approving, setApproving] = useState(false);
  const [isRefetching, setIsRefetching] = useState(false);
  const router = useRouter();

  // Determine if we're in a processing state that needs live updates
  const isProcessing = receipt.status === 'pending_ocr';

  // Fetch latest line items when receipt status changes
  const refetchLineItems = useCallback(async () => {
    setIsRefetching(true);
    try {
      const supabase = createClient();
      const { data: lineItemsData } = await supabase
        .from('receipt_line_items')
        .select(`
          *,
          product:products(id, name, sku)
        `)
        .eq('receipt_id', receipt.id)
        .order('created_at', { ascending: true });

      if (lineItemsData) {
        setItems(lineItemsData as typeof items);
      }
    } catch (error) {
      console.error('Error refetching line items:', error);
    } finally {
      setIsRefetching(false);
    }
  }, [receipt.id]);

  // Subscribe to receipt and line item changes
  useEffect(() => {
    const supabase = createClient();
    const channels: ReturnType<typeof supabase.channel>[] = [];
    
    // Subscribe to receipt changes while processing
    if (isProcessing) {
      const receiptChannel = supabase
        .channel(`receipt-${receipt.id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'receipts',
            filter: `id=eq.${receipt.id}`,
          },
          (payload) => {
            const newStatus = (payload.new as Receipt).status;
            const oldStatus = receipt.status;
            
            // Update receipt state
            setReceipt(prev => ({ ...prev, ...payload.new as Receipt }));
            
            // Refetch line items when transitioning from pending_ocr to pending_review
            if (oldStatus === 'pending_ocr' && newStatus === 'pending_review') {
              refetchLineItems();
            }
          }
        )
        .subscribe();
      channels.push(receiptChannel);
    }

    // Subscribe to line item changes to keep match status updated
    const lineItemsChannel = supabase
      .channel(`line-items-${receipt.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'receipt_line_items',
          filter: `receipt_id=eq.${receipt.id}`,
        },
        () => {
          // Refetch line items when any change occurs (INSERT, UPDATE, DELETE)
          refetchLineItems();
        }
      )
      .subscribe();
    channels.push(lineItemsChannel);

    // Cleanup subscriptions on unmount
    return () => {
      channels.forEach(channel => supabase.removeChannel(channel));
    };
  }, [receipt.id, receipt.status, isProcessing, refetchLineItems]);

  const canApprove = receipt.status === 'pending_review' && 
    items.every(item => item.match_status === 'confirmed' || item.match_status === 'skipped' || item.match_status === 'auto_matched');

  const handleConfirmMatch = async (lineItemId: string, productId: string) => {
    try {
      const response = await fetch(`/api/receipts/${receipt.id}/line-items/${lineItemId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          product_id: productId,
          create_mapping: true,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to update line item');
      }

      // Update local state
      setItems(prev => prev.map(item => 
        item.id === lineItemId 
          ? { ...item, product_id: productId, match_status: 'confirmed' as MatchStatus }
          : item
      ));
    } catch (error) {
      console.error('Error confirming match:', error);
    }
  };

  const handleSkipItem = async (lineItemId: string) => {
    try {
      const response = await fetch(`/api/receipts/${receipt.id}/line-items/${lineItemId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          action: 'skip',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to skip line item');
      }

      // Update local state
      setItems(prev => prev.map(item => 
        item.id === lineItemId 
          ? { ...item, match_status: 'skipped' as MatchStatus }
          : item
      ));
    } catch (error) {
      console.error('Error skipping item:', error);
    }
  };

  const handleApprove = async () => {
    setApproving(true);
    try {
      const response = await fetch(`/api/receipts/${receipt.id}/approve`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error('Failed to approve receipt');
      }

      router.push('/receipts');
      router.refresh();
    } catch (error) {
      console.error('Error approving receipt:', error);
    } finally {
      setApproving(false);
    }
  };

  const getMatchStatusBadge = (status: MatchStatus) => {
    switch (status) {
      case 'unmatched':
        return <Badge variant="danger" size="sm">Unmatched</Badge>;
      case 'auto_matched':
        return <Badge variant="warning" size="sm">Match Found</Badge>;
      case 'confirmed':
        return <Badge variant="success" size="sm">Confirmed ✓</Badge>;
      case 'skipped':
        return <Badge variant="default" size="sm">Skipped</Badge>;
      default:
        return <Badge variant="default" size="sm">{status}</Badge>;
    }
  };

  return (
    <Card 
      title="Line Items" 
      footer={
        receipt.status === 'pending_review' && (
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => router.push('/receipts')}>
              Cancel
            </Button>
            <Button 
              onClick={handleApprove} 
              disabled={!canApprove || approving}
            >
              {approving ? 'Approving...' : 'Approve Receipt'}
            </Button>
          </div>
        )
      }
    >
      {isRefetching && (
        <div className="flex items-center justify-center gap-2 p-4 bg-primary-50 rounded-lg mb-4">
          <Spinner size="sm" />
          <span className="text-sm text-primary-600">Loading line items...</span>
        </div>
      )}
      
      {items.length === 0 ? (
        <div className="text-center py-8 text-secondary-500">
          {isProcessing ? (
            <div className="flex flex-col items-center gap-3">
              <Spinner size="lg" />
              <p className="font-medium text-secondary-700">Processing receipt...</p>
              <p className="text-sm">OCR is extracting line items. This page will update automatically.</p>
            </div>
          ) : (
            <p>No line items found for this receipt.</p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Progress indicator */}
          {(() => {
            const autoResolvedCount = items.filter(
              i => i.match_status === 'auto_matched' || i.match_status === 'confirmed'
            ).length;
            const highConfidenceCount = items.filter(
              i => i.match_status === 'confirmed'
            ).length;
            const needsReviewCount = items.filter(
              i => i.match_status === 'auto_matched'
            ).length;
            const skippedCount = items.filter(i => i.match_status === 'skipped').length;
            const unmatchedCount = items.filter(i => i.match_status === 'unmatched').length;
            const readyCount = items.filter(
              i => i.match_status === 'confirmed' || i.match_status === 'skipped' || i.match_status === 'auto_matched'
            ).length;

            return (
              <div className="flex flex-col gap-2 p-3 bg-secondary-50 rounded-lg">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-secondary-600">
                    {readyCount} of {items.length} items ready
                  </span>
                  <span className="text-sm font-medium text-secondary-700">
                    {autoResolvedCount} auto-resolved ({highConfidenceCount} high-confidence, {needsReviewCount} needs review)
                  </span>
                </div>
                <div className="flex gap-4 justify-end">
                  {getMatchStatusBadge('confirmed')}
                  <span className="text-sm text-secondary-500">{highConfidenceCount}</span>
                  {getMatchStatusBadge('auto_matched')}
                  <span className="text-sm text-secondary-500">{needsReviewCount}</span>
                  {getMatchStatusBadge('skipped')}
                  <span className="text-sm text-secondary-500">{skippedCount}</span>
                  {unmatchedCount > 0 && (
                    <>
                      {getMatchStatusBadge('unmatched')}
                      <span className="text-sm text-secondary-500">{unmatchedCount}</span>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Line items */}
          {items.map((item) => (
            <div key={item.id} className="border-b border-secondary-100 pb-4 last:border-0">
              {item.match_status === 'confirmed' || item.match_status === 'skipped' || item.match_status === 'auto_matched' ? (
                // Show confirmed/skipped/auto_matched items in compact form
                <div className="flex items-center justify-between p-3 bg-secondary-50 rounded-lg">
                  <div>
                    <p className="font-medium text-secondary-900">{item.raw_description}</p>
                    {item.product && (
                      <p className="text-sm text-secondary-500">→ {item.product.name}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-secondary-500">
                      {item.qty} × ${item.unit_cost?.toFixed(2) ?? '—'}
                    </span>
                    {getMatchStatusBadge(item.match_status)}
                  </div>
                </div>
              ) : (
                // Show full review UI for items needing attention
                <LineItemReview
                  lineItem={item}
                  products={products}
                  onConfirm={(productId) => handleConfirmMatch(item.id, productId)}
                  onSkip={() => handleSkipItem(item.id)}
                />
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
