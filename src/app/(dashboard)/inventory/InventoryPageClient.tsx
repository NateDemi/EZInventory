'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Card } from '@/components/ui';
import { AddProductModal, ProductCsvImportModal, ProductTable } from '@/components/inventory';
import type { Product, Inventory } from '@/types/database';

interface InventoryPageClientProps {
  products: Array<Product & { inventory?: Inventory }>;
  categories: string[];
  currentCategory?: string;
  showLowStockOnly: boolean;
  totalProducts: number;
  lowStockCount: number;
  storeId: string;
}

export function InventoryPageClient({
  products,
  categories,
  currentCategory,
  showLowStockOnly,
  totalProducts,
  lowStockCount,
  storeId,
}: InventoryPageClientProps) {
  const router = useRouter();
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);

  const handleProductSuccess = () => {
    // Refresh the page data after product creation
    router.refresh();
  };

  return (
    <>
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Inventory</h1>
          <p className="text-secondary-500">Manage your product inventory</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowImportModal(true)}>
            Import CSV
          </Button>
          <Button variant="secondary" onClick={() => setShowAddModal(true)}>
            + New Product
          </Button>
        </div>
      </div>

      {/* Quick Filters */}
      <div className="flex flex-wrap gap-2">
        <Link href="/inventory">
          <Button 
            variant={!showLowStockOnly && !currentCategory ? 'primary' : 'secondary'} 
            size="sm"
          >
            All Products ({totalProducts})
          </Button>
        </Link>
        <Link href="/inventory?lowStock=true">
          <Button 
            variant={showLowStockOnly ? 'primary' : 'secondary'} 
            size="sm"
          >
            Low Stock ({lowStockCount})
          </Button>
        </Link>
        {categories.map(category => (
          <Link key={category} href={`/inventory?category=${encodeURIComponent(category)}`}>
            <Button 
              variant={currentCategory === category ? 'primary' : 'secondary'} 
              size="sm"
            >
              {category}
            </Button>
          </Link>
        ))}
      </div>

      {/* Products Table */}
      <Card>
        <ProductTable
          products={products}
          showLowStockOnly={showLowStockOnly}
        />
      </Card>

      <AddProductModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSuccess={handleProductSuccess}
      />

      <ProductCsvImportModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        onSuccess={handleProductSuccess}
        storeId={storeId}
      />
    </>
  );
}
