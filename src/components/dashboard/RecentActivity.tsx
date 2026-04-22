'use client';

import { useEffect, useState, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { Badge, Spinner } from '@/components/ui';
import type { InventoryTransaction, TransactionType } from '@/types/database';

interface RecentActivityProps {
  storeId: string;
  limit?: number;
}

interface ActivityItem extends InventoryTransaction {
  product_name?: string;
}

const getTransactionLabel = (type: TransactionType): string => {
  const labels: Record<TransactionType, string> = {
    receipt_in: 'Receipt',
    pos_sale: 'Sale',
    adjustment: 'Adjustment',
    transfer_in: 'Transfer In',
    transfer_out: 'Transfer Out',
    shrink: 'Shrinkage',
  };
  return labels[type] || type;
};

const getTransactionVariant = (type: TransactionType): 'success' | 'danger' | 'info' | 'warning' | 'default' => {
  switch (type) {
    case 'receipt_in':
    case 'transfer_in':
      return 'success';
    case 'pos_sale':
    case 'transfer_out':
    case 'shrink':
      return 'danger';
    case 'adjustment':
      return 'info';
    default:
      return 'default';
  }
};

export function RecentActivity({ storeId, limit = 10 }: RecentActivityProps) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const listRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  useEffect(() => {
    const fetchActivities = async () => {
      const { data, error } = await supabase
        .from('inventory_transactions')
        .select(`
          *,
          products:product_id (name)
        `)
        .eq('store_id', storeId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && data) {
        setActivities(
          (data as Array<InventoryTransaction & { products: { name: string } | null }>).map((item) => ({
            ...item,
            product_name: item.products?.name,
          }))
        );
      }
      setLoading(false);
    };

    fetchActivities();

    // Subscribe to realtime updates
    const channel = supabase
      .channel(`inventory_transactions:${storeId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'inventory_transactions',
          filter: `store_id=eq.${storeId}`,
        },
        async (payload) => {
          // Fetch product name for new transaction
          const { data: productData } = await supabase
            .from('products')
            .select('name')
            .eq('id', (payload.new as InventoryTransaction).product_id)
            .single();

          const newActivity: ActivityItem = {
            ...(payload.new as InventoryTransaction),
            product_name: (productData as { name: string } | null)?.name,
          };

          setActivities((prev) => [newActivity, ...prev.slice(0, limit - 1)]);

          // Auto-scroll to top
          if (listRef.current) {
            listRef.current.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [storeId, limit, supabase]);

  const formatTime = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;
    return date.toLocaleDateString();
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner size="lg" />
      </div>
    );
  }

  if (activities.length === 0) {
    return (
      <div className="text-center py-8 text-secondary-500">
        No recent activity
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="divide-y divide-secondary-100 max-h-96 overflow-y-auto"
    >
      {activities.map((activity) => (
        <div
          key={activity.id}
          className="flex items-start gap-4 py-3 px-1 animate-fade-in"
        >
          <div className="flex-1 min-w-0">
            <p className="font-medium text-secondary-900 truncate">
              {activity.product_name || 'Unknown Product'}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <Badge
                variant={getTransactionVariant(activity.transaction_type)}
                size="sm"
              >
                {getTransactionLabel(activity.transaction_type)}
              </Badge>
              <span
                className={`text-sm font-medium ${
                  activity.qty_delta > 0
                    ? 'text-success-600'
                    : 'text-danger-600'
                }`}
              >
                {activity.qty_delta > 0 ? '+' : ''}
                {activity.qty_delta}
              </span>
            </div>
          </div>
          <span className="text-xs text-secondary-400 whitespace-nowrap">
            {formatTime(activity.created_at)}
          </span>
        </div>
      ))}
    </div>
  );
}
