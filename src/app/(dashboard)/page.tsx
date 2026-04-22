import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { KPICard } from '@/components/dashboard/KPICard';
import { LowStockAlert } from '@/components/dashboard/LowStockAlert';
import { RecentActivity } from '@/components/dashboard/RecentActivity';
import { Card, Button } from '@/components/ui';
import type { Product, Inventory, Receipt } from '@/types/database';

export default async function DashboardPage() {
  const supabase = await createClient();
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch products with inventory data
  const { data: productsData } = await supabase
    .from('products')
    .select(`
      *,
      inventory:inventory(*)
    `)
    .eq('store_id', store.id)
    .eq('is_active', true);

  const products = (productsData ?? []) as Array<Product & { inventory: Inventory[] }>;
  
  // Transform to expected format
  const productsWithInventory = products.map((p) => ({
    ...p,
    inventory: p.inventory?.[0] ?? undefined,
  }));

  // Calculate low stock products (qty_on_hand <= reorder_point)
  const lowStockProducts = productsWithInventory.filter((p) => {
    const qty = p.inventory?.qty_on_hand ?? 0;
    return qty <= p.reorder_point;
  });

  // Fetch pending receipts count
  const { count: pendingReceiptsCount } = await supabase
    .from('receipts')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', store.id)
    .in('status', ['pending_ocr', 'pending_review']);

  // Fetch recent receipts for today's received count
  const today = new Date().toISOString().split('T')[0];
  const { count: receivedTodayCount } = await supabase
    .from('receipts')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', store.id)
    .eq('status', 'approved')
    .gte('created_at', `${today}T00:00:00`);

  // Fetch today's sales transactions
  const { data: todayTransactions } = await supabase
    .from('inventory_transactions')
    .select('qty_delta')
    .eq('store_id', store.id)
    .eq('transaction_type', 'pos_sale')
    .gte('created_at', `${today}T00:00:00`) as { data: { qty_delta: number }[] | null };

  const soldTodayCount = Math.abs(
    (todayTransactions ?? []).reduce((sum, t) => sum + t.qty_delta, 0)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Dashboard</h1>
          <p className="text-secondary-500">Welcome back to {store.name}</p>
        </div>
        <div className="flex gap-3">
          <Link href="/receipts/new">
            <Button>Upload Receipt</Button>
          </Link>
          <Link href="/inventory">
            <Button variant="secondary">View Inventory</Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard
          title="Low Stock Items"
          value={lowStockProducts.length}
          trend={lowStockProducts.length > 0 ? 'down' : 'neutral'}
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          }
        />
        <KPICard
          title="Pending Receipts"
          value={pendingReceiptsCount ?? 0}
          trend={pendingReceiptsCount && pendingReceiptsCount > 0 ? 'up' : 'neutral'}
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          }
        />
        <KPICard
          title="Received Today"
          value={receivedTodayCount ?? 0}
          trend="up"
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
          }
        />
        <KPICard
          title="Sold Today"
          value={soldTodayCount.toFixed(0)}
          trend="neutral"
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
          }
        />
      </div>

      {/* Main content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Recent Activity */}
        <div className="lg:col-span-2">
          <Card title="Recent Activity">
            <RecentActivity storeId={store.id} limit={10} />
          </Card>
        </div>

        {/* Low Stock Alerts */}
        <div>
          <Card title="Low Stock Alerts">
            <LowStockAlert products={productsWithInventory} />
          </Card>
        </div>
      </div>

      {/* Total Products Summary */}
      <Card title="Inventory Summary">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div className="text-center">
            <p className="text-3xl font-bold text-secondary-900">{products.length}</p>
            <p className="text-sm text-secondary-500">Total Products</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-success-600">{products.length - lowStockProducts.length}</p>
            <p className="text-sm text-secondary-500">In Stock</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-warning-600">{lowStockProducts.filter(p => (p.inventory?.qty_on_hand ?? 0) > 0).length}</p>
            <p className="text-sm text-secondary-500">Low Stock</p>
          </div>
          <div className="text-center">
            <p className="text-3xl font-bold text-danger-600">{lowStockProducts.filter(p => (p.inventory?.qty_on_hand ?? 0) === 0).length}</p>
            <p className="text-sm text-secondary-500">Out of Stock</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
