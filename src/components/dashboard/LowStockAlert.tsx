'use client';

import { useMemo } from 'react';
import { Badge } from '@/components/ui';
import type { Product, Inventory } from '@/types/database';

interface LowStockAlertProps {
  products: Array<Product & { inventory?: Inventory }>;
  onClick?: (productId: string) => void;
}

export function LowStockAlert({ products, onClick }: LowStockAlertProps) {
  const lowStockProducts = useMemo(() => {
    return products
      .filter((p) => {
        const qty = p.inventory?.qty_on_hand ?? 0;
        return qty <= p.reorder_point;
      })
      .sort((a, b) => {
        // Sort by urgency: lowest stock percentage first
        const aRatio = (a.inventory?.qty_on_hand ?? 0) / (a.reorder_point || 1);
        const bRatio = (b.inventory?.qty_on_hand ?? 0) / (b.reorder_point || 1);
        return aRatio - bRatio;
      });
  }, [products]);

  const getUrgencyLevel = (
    product: Product & { inventory?: Inventory }
  ): 'critical' | 'warning' | 'low' => {
    const qty = product.inventory?.qty_on_hand ?? 0;
    const ratio = qty / (product.reorder_point || 1);
    
    if (qty === 0) return 'critical';
    if (ratio <= 0.5) return 'critical';
    if (ratio <= 0.75) return 'warning';
    return 'low';
  };

  const getUrgencyBadge = (level: 'critical' | 'warning' | 'low') => {
    switch (level) {
      case 'critical':
        return <Badge variant="danger" size="sm">Critical</Badge>;
      case 'warning':
        return <Badge variant="warning" size="sm">Warning</Badge>;
      default:
        return <Badge variant="info" size="sm">Low</Badge>;
    }
  };

  if (lowStockProducts.length === 0) {
    return (
      <div className="text-center py-8 text-secondary-500">
        <svg
          className="h-12 w-12 mx-auto mb-3 text-success-500"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
        <p>All products are well-stocked</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between pb-2 border-b border-secondary-200">
        <span className="text-sm font-medium text-secondary-700">
          {lowStockProducts.length} item{lowStockProducts.length !== 1 ? 's' : ''} need attention
        </span>
      </div>
      <div className="divide-y divide-secondary-100 max-h-80 overflow-y-auto">
        {lowStockProducts.map((product) => {
          const urgency = getUrgencyLevel(product);
          const qty = product.inventory?.qty_on_hand ?? 0;
          
          return (
            <div
              key={product.id}
              onClick={() => onClick?.(product.id)}
              className={`py-3 px-1 ${
                onClick ? 'cursor-pointer hover:bg-secondary-50' : ''
              } transition-colors`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-secondary-900 truncate">
                    {product.name}
                  </p>
                  {product.sku && (
                    <p className="text-xs text-secondary-400">SKU: {product.sku}</p>
                  )}
                </div>
                {getUrgencyBadge(urgency)}
              </div>
              <div className="mt-2 flex items-center gap-4">
                <div className="flex-1">
                  <div className="h-2 bg-secondary-200 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        urgency === 'critical'
                          ? 'bg-danger-500'
                          : urgency === 'warning'
                          ? 'bg-warning-500'
                          : 'bg-primary-500'
                      }`}
                      style={{
                        width: `${Math.min(100, (qty / product.reorder_point) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
                <span className="text-sm text-secondary-600 whitespace-nowrap">
                  <span
                    className={
                      urgency === 'critical'
                        ? 'text-danger-600 font-semibold'
                        : 'font-medium'
                    }
                  >
                    {qty}
                  </span>
                  <span className="text-secondary-400">
                    {' '}/ {product.reorder_point}
                  </span>
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
