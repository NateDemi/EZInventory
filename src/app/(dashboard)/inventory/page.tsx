import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { InventoryPageClient } from './InventoryPageClient';
import type { Product, Inventory } from '@/types/database';

interface InventoryPageProps {
  searchParams: Promise<{
    search?: string;
    category?: string;
    lowStock?: string;
  }>;
}

export default async function InventoryPage({ searchParams }: InventoryPageProps) {
  const supabase = await createClient();
  const params = await searchParams;
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Build query for products with inventory
  let query = supabase
    .from('products')
    .select(`
      *,
      inventory:inventory(*)
    `)
    .eq('store_id', store.id)
    .eq('is_active', true)
    .order('name', { ascending: true });

  // Apply category filter if provided
  if (params.category) {
    query = query.eq('category', params.category);
  }

  const { data: productsData, error } = await query;

  if (error) {
    console.error('Error fetching products:', error);
  }

  const products = (productsData ?? []) as Array<Product & { inventory: Inventory[] }>;

  // Transform to expected format for ProductTable
  const productsWithInventory = products.map((p) => ({
    ...p,
    inventory: p.inventory?.[0] ?? undefined,
  }));

  // Get unique categories for filter
  const categories = Array.from(new Set(products.map(p => p.category).filter(Boolean))) as string[];

  // Check if we should show only low stock items
  const showLowStockOnly = params.lowStock === 'true';

  // Calculate low stock count
  const lowStockCount = productsWithInventory.filter(
    p => (p.inventory?.qty_on_hand ?? 0) <= p.reorder_point
  ).length;

  return (
    <div className="space-y-6">
      <InventoryPageClient
        products={productsWithInventory}
        categories={categories}
        currentCategory={params.category}
        showLowStockOnly={showLowStockOnly}
        totalProducts={products.length}
        lowStockCount={lowStockCount}
        storeId={store.id}
      />
    </div>
  );
}
