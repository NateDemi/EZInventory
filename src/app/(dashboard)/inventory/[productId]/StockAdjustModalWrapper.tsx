'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import { StockAdjustModal } from '@/components/inventory/StockAdjustModal';
import type { Product, TransactionType } from '@/types/database';

interface StockAdjustModalWrapperProps {
  product: Product;
  currentQty: number;
  storeId: string;
}

interface AdjustmentData {
  qty_delta: number;
  transaction_type: TransactionType;
  notes?: string;
}

export function StockAdjustModalWrapper({ product, currentQty, storeId }: StockAdjustModalWrapperProps) {
  const [isOpen, setIsOpen] = useState(false);
  const router = useRouter();

  const handleSubmit = async (adjustment: AdjustmentData) => {
    try {
      const response = await fetch('/api/inventory/adjust', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          storeId,
          productId: product.id,
          qtyDelta: adjustment.qty_delta,
          transactionType: adjustment.transaction_type,
          source: 'manual',
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to adjust inventory');
      }

      router.refresh();
    } catch (error) {
      console.error('Error adjusting inventory:', error);
    }
  };

  return (
    <>
      <Button onClick={() => setIsOpen(true)} className="w-full">
        Adjust Stock
      </Button>
      <StockAdjustModal
        product={product}
        currentQty={currentQty}
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onSubmit={handleSubmit}
      />
    </>
  );
}
