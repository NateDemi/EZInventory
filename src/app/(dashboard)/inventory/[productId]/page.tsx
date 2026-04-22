import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Badge, Button } from '@/components/ui';
import { StockAdjustModalWrapper } from './StockAdjustModalWrapper';
import type { Product, Inventory, InventoryTransaction } from '@/types/database';

interface ProductDetailPageProps {
  params: Promise<{
    productId: string;
  }>;
}

export default async function ProductDetailPage({ params }: ProductDetailPageProps) {
  const supabase = await createClient();
  const { productId } = await params;
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch product with inventory
  const { data: productData, error: productError } = await supabase
    .from('products')
    .select(`
      *,
      inventory:inventory(*)
    `)
    .eq('id', productId)
    .eq('store_id', store.id)
    .single();

  if (productError || !productData) {
    notFound();
  }

  const product = productData as Product & { inventory: Inventory[] };
  const inventory = product.inventory?.[0];
  const currentQty = inventory?.qty_on_hand ?? 0;

  // Fetch transaction history
  const { data: transactionsData } = await supabase
    .from('inventory_transactions')
    .select('*')
    .eq('product_id', productId)
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .limit(50);

  const transactions = (transactionsData ?? []) as InventoryTransaction[];

  // Check stock status
  const isLowStock = currentQty <= product.reorder_point;
  const isOutOfStock = currentQty === 0;

  const getStockBadge = () => {
    if (isOutOfStock) return <Badge variant="danger">Out of Stock</Badge>;
    if (isLowStock) return <Badge variant="warning">Low Stock</Badge>;
    return <Badge variant="success">In Stock</Badge>;
  };

  const getTransactionBadge = (type: string) => {
    switch (type) {
      case 'receipt_in':
        return <Badge variant="success">Receipt</Badge>;
      case 'pos_sale':
        return <Badge variant="danger">Sale</Badge>;
      case 'adjustment':
        return <Badge variant="info">Adjustment</Badge>;
      case 'shrink':
        return <Badge variant="warning">Shrinkage</Badge>;
      case 'transfer_in':
        return <Badge variant="success">Transfer In</Badge>;
      case 'transfer_out':
        return <Badge variant="danger">Transfer Out</Badge>;
      default:
        return <Badge variant="default">{type}</Badge>;
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-2 text-sm text-secondary-500">
        <Link href="/inventory" className="hover:text-primary-600">
          Inventory
        </Link>
        <span>/</span>
        <span className="text-secondary-900">{product.name}</span>
      </div>

      {/* Product Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-secondary-900">{product.name}</h1>
            {getStockBadge()}
          </div>
          {product.sku && (
            <p className="text-secondary-500 mt-1">SKU: {product.sku}</p>
          )}
        </div>
        <Link href="/inventory">
          <Button variant="secondary">Back to Inventory</Button>
        </Link>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Stock Level Card */}
        <Card title="Current Stock" className="lg:col-span-1">
          <div className="text-center py-4">
            <p className={`text-5xl font-bold ${isOutOfStock ? 'text-danger-600' : isLowStock ? 'text-warning-600' : 'text-success-600'}`}>
              {currentQty}
            </p>
            <p className="text-secondary-500 mt-2">{product.unit_of_measure}</p>
            
            <div className="mt-6 space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-secondary-500">Reorder Point</span>
                <span className="font-medium">{product.reorder_point}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-secondary-500">Reorder Qty</span>
                <span className="font-medium">{product.reorder_qty}</span>
              </div>
            </div>

            <div className="mt-6">
              <StockAdjustModalWrapper 
                product={product} 
                currentQty={currentQty}
                storeId={store.id}
              />
            </div>
          </div>
        </Card>

        {/* Product Info Card */}
        <Card title="Product Details" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-6">
            <div>
              <label className="text-sm text-secondary-500">Category</label>
              <p className="font-medium text-secondary-900">{product.category || '—'}</p>
            </div>
            <div>
              <label className="text-sm text-secondary-500">UPC</label>
              <p className="font-medium text-secondary-900">{product.upc || '—'}</p>
            </div>
            <div>
              <label className="text-sm text-secondary-500">Unit Cost</label>
              <p className="font-medium text-secondary-900">
                {product.unit_cost !== null ? `$${product.unit_cost.toFixed(2)}` : '—'}
              </p>
            </div>
            <div>
              <label className="text-sm text-secondary-500">Retail Price</label>
              <p className="font-medium text-secondary-900">
                {product.retail_price !== null ? `$${product.retail_price.toFixed(2)}` : '—'}
              </p>
            </div>
            <div>
              <label className="text-sm text-secondary-500">Unit of Measure</label>
              <p className="font-medium text-secondary-900">{product.unit_of_measure}</p>
            </div>
            <div>
              <label className="text-sm text-secondary-500">Status</label>
              <p className="font-medium text-secondary-900">
                {product.is_active ? 'Active' : 'Inactive'}
              </p>
            </div>
          </div>
        </Card>
      </div>

      {/* Transaction History */}
      <Card title="Transaction History">
        {transactions.length === 0 ? (
          <div className="text-center py-8 text-secondary-500">
            No transactions recorded for this product yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-secondary-200">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Type</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Quantity</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-secondary-50">
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {formatDate(tx.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      {getTransactionBadge(tx.transaction_type)}
                    </td>
                    <td className={`px-4 py-3 text-sm text-right font-medium ${tx.qty_delta > 0 ? 'text-success-600' : 'text-danger-600'}`}>
                      {tx.qty_delta > 0 ? '+' : ''}{tx.qty_delta}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-500">
                      {tx.source || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
