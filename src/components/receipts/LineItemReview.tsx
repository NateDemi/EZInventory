'use client';

import { useState, useMemo } from 'react';
import { Button, Input } from '@/components/ui';
import { MatchBadge } from './MatchBadge';
import type { ReceiptLineItem, Product } from '@/types/database';
import { cn } from '@/lib/utils';

interface LineItemReviewProps {
  lineItem: ReceiptLineItem;
  products: Product[];
  onConfirm: (productId: string) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function LineItemReview({
  lineItem,
  products,
  onConfirm,
  onSkip,
}: LineItemReviewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    lineItem.product_id
  );
  const [isConfirming, setIsConfirming] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);

  const isLoading = isConfirming || isSkipping;

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) {
      return products.slice(0, 10);
    }
    const query = searchQuery.toLowerCase();
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.sku?.toLowerCase().includes(query) ||
          p.upc?.toLowerCase().includes(query)
      )
      .slice(0, 10);
  }, [products, searchQuery]);

  const matchedProduct = products.find((p) => p.id === lineItem.product_id);
  const selectedProduct = products.find((p) => p.id === selectedProductId);

  const handleConfirm = async () => {
    if (selectedProductId && !isLoading) {
      setIsConfirming(true);
      try {
        await onConfirm(selectedProductId);
      } finally {
        setIsConfirming(false);
      }
    }
  };

  const handleSkip = async () => {
    if (!isLoading) {
      setIsSkipping(true);
      try {
        await onSkip();
      } finally {
        setIsSkipping(false);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-4 border rounded-lg bg-white">
      {/* Left: Raw OCR Data */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="font-medium text-secondary-900">OCR Result</h4>
          <MatchBadge
            status={lineItem.match_status}
            confidence={lineItem.match_confidence ?? undefined}
          />
        </div>
        <div className="space-y-3 p-4 bg-secondary-50 rounded-lg">
          <div>
            <label className="text-xs font-medium text-secondary-500 uppercase">
              Description
            </label>
            <p className="text-secondary-900 font-mono">
              {lineItem.raw_description}
            </p>
          </div>
          {lineItem.raw_sku && (
            <div>
              <label className="text-xs font-medium text-secondary-500 uppercase">
                SKU
              </label>
              <p className="text-secondary-900 font-mono">{lineItem.raw_sku}</p>
            </div>
          )}
          <div className="flex gap-6">
            <div>
              <label className="text-xs font-medium text-secondary-500 uppercase">
                Quantity
              </label>
              <p className="text-secondary-900">{lineItem.qty}</p>
            </div>
            {lineItem.unit_cost !== null && (
              <div>
                <label className="text-xs font-medium text-secondary-500 uppercase">
                  Unit Cost
                </label>
                <p className="text-secondary-900">
                  ${lineItem.unit_cost.toFixed(2)}
                </p>
              </div>
            )}
            {lineItem.line_total !== null && (
              <div>
                <label className="text-xs font-medium text-secondary-500 uppercase">
                  Line Total
                </label>
                <p className="text-secondary-900">
                  ${lineItem.line_total.toFixed(2)}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Current match if exists */}
        {matchedProduct && (
          <div className="p-3 border border-primary-200 bg-primary-50 rounded-lg">
            <label className="text-xs font-medium text-primary-600 uppercase">
              Auto-Matched Product
            </label>
            <p className="text-secondary-900 font-medium">
              {matchedProduct.name}
            </p>
            {matchedProduct.sku && (
              <p className="text-sm text-secondary-500">
                SKU: {matchedProduct.sku}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Right: Product Selection */}
      <div className="space-y-4">
        <h4 className="font-medium text-secondary-900">Select Product</h4>
        
        <Input
          type="search"
          placeholder="Search by name, SKU, or UPC..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />

        <div className="h-48 overflow-y-auto border rounded-lg">
          {filteredProducts.length === 0 ? (
            <div className="p-4 text-center text-secondary-500">
              No products found
            </div>
          ) : (
            <ul className="divide-y divide-secondary-100">
              {filteredProducts.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedProductId(product.id)}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors',
                      selectedProductId === product.id
                        ? 'bg-primary-50 border-l-4 border-primary-500'
                        : 'hover:bg-secondary-50'
                    )}
                  >
                    <p className="font-medium text-secondary-900">
                      {product.name}
                    </p>
                    <div className="flex gap-4 text-sm text-secondary-500">
                      {product.sku && <span>SKU: {product.sku}</span>}
                      {product.category && <span>{product.category}</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Selected product summary */}
        {selectedProduct && selectedProductId !== lineItem.product_id && (
          <div className="p-3 border border-success-200 bg-success-50 rounded-lg">
            <label className="text-xs font-medium text-success-600 uppercase">
              Selected Product
            </label>
            <p className="text-secondary-900 font-medium">
              {selectedProduct.name}
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <Button
            onClick={handleConfirm}
            disabled={!selectedProductId || isLoading}
            loading={isConfirming}
            className="flex-1"
          >
            Confirm Match
          </Button>
          <Button
            variant="secondary"
            onClick={handleSkip}
            disabled={isLoading}
            loading={isSkipping}
          >
            Skip
          </Button>
        </div>
      </div>
    </div>
  );
}
