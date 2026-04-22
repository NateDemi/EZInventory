'use client';

import { useState, useMemo } from 'react';
import { Badge, Input, Select, Spinner } from '@/components/ui';
import type { Product, Inventory } from '@/types/database';
import { cn } from '@/lib/utils';

interface ProductTableProps {
  products: Array<Product & { inventory?: Inventory }>;
  onSelect?: (productId: string) => void;
  showLowStockOnly?: boolean;
  loading?: boolean;
}

type SortField = 'name' | 'stock' | 'category';
type SortDirection = 'asc' | 'desc';

const PAGE_SIZE = 10;

export function ProductTable({
  products,
  onSelect,
  showLowStockOnly = false,
  loading = false,
}: ProductTableProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');
  const [currentPage, setCurrentPage] = useState(1);

  // Get unique categories
  const categories = useMemo(() => {
    const cats = new Set(products.map((p) => p.category).filter(Boolean));
    return Array.from(cats).sort() as string[];
  }, [products]);

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    let result = [...products];

    // Low stock filter
    if (showLowStockOnly) {
      result = result.filter((p) => {
        const qty = p.inventory?.qty_on_hand ?? 0;
        return qty <= p.reorder_point;
      });
    }

    // Search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.sku?.toLowerCase().includes(query) ||
          p.category?.toLowerCase().includes(query)
      );
    }

    // Category filter
    if (categoryFilter) {
      result = result.filter((p) => p.category === categoryFilter);
    }

    // Sort
    result.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'name':
          comparison = a.name.localeCompare(b.name);
          break;
        case 'stock':
          comparison =
            (a.inventory?.qty_on_hand ?? 0) - (b.inventory?.qty_on_hand ?? 0);
          break;
        case 'category':
          comparison = (a.category ?? '').localeCompare(b.category ?? '');
          break;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [products, showLowStockOnly, searchQuery, categoryFilter, sortField, sortDirection]);

  // Pagination
  const totalPages = Math.ceil(filteredProducts.length / PAGE_SIZE);
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE
  );

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => (
    <span className="ml-1 inline-flex flex-col">
      <svg
        className={cn(
          'h-2 w-2',
          sortField === field && sortDirection === 'asc'
            ? 'text-primary-600'
            : 'text-secondary-300'
        )}
        fill="currentColor"
        viewBox="0 0 8 4"
      >
        <path d="M4 0l4 4H0z" />
      </svg>
      <svg
        className={cn(
          'h-2 w-2',
          sortField === field && sortDirection === 'desc'
            ? 'text-primary-600'
            : 'text-secondary-300'
        )}
        fill="currentColor"
        viewBox="0 0 8 4"
      >
        <path d="M4 4L0 0h8z" />
      </svg>
    </span>
  );

  const isLowStock = (product: Product & { inventory?: Inventory }) => {
    const qty = product.inventory?.qty_on_hand ?? 0;
    return qty <= product.reorder_point;
  };

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          <Input
            type="search"
            placeholder="Search by name, SKU, or category..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
          />
        </div>
        <div className="w-full sm:w-48">
          <Select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            options={[
              { value: '', label: 'All Categories' },
              ...categories.map((cat) => ({ value: cat, label: cat })),
            ]}
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border border-secondary-200">
        <table className="min-w-full divide-y divide-secondary-200">
          <thead className="bg-secondary-50">
            <tr>
              <th
                scope="col"
                className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-secondary-500 cursor-pointer"
                onClick={() => handleSort('name')}
              >
                <span className="flex items-center">
                  Product Name
                  <SortIcon field="name" />
                </span>
              </th>
              <th
                scope="col"
                className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-secondary-500"
              >
                SKU
              </th>
              <th
                scope="col"
                className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-secondary-500 cursor-pointer"
                onClick={() => handleSort('category')}
              >
                <span className="flex items-center">
                  Category
                  <SortIcon field="category" />
                </span>
              </th>
              <th
                scope="col"
                className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-secondary-500 cursor-pointer"
                onClick={() => handleSort('stock')}
              >
                <span className="flex items-center">
                  Stock
                  <SortIcon field="stock" />
                </span>
              </th>
              <th
                scope="col"
                className="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-secondary-500"
              >
                Status
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary-200 bg-white">
            {loading ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <Spinner size="lg" />
                </td>
              </tr>
            ) : paginatedProducts.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-6 py-12 text-center text-sm text-secondary-500"
                >
                  No products found
                </td>
              </tr>
            ) : (
              paginatedProducts.map((product) => (
                <tr
                  key={product.id}
                  onClick={() => onSelect?.(product.id)}
                  className={cn(
                    'transition-colors',
                    onSelect && 'cursor-pointer hover:bg-secondary-50'
                  )}
                >
                  <td className="whitespace-nowrap px-6 py-4">
                    <span className="font-medium text-secondary-900">
                      {product.name}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-secondary-500">
                    {product.sku || '-'}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm text-secondary-500">
                    {product.category || '-'}
                  </td>
                  <td className="whitespace-nowrap px-6 py-4 text-sm">
                    <span
                      className={cn(
                        'font-medium',
                        isLowStock(product)
                          ? 'text-danger-600'
                          : 'text-secondary-900'
                      )}
                    >
                      {product.inventory?.qty_on_hand ?? 0}
                    </span>
                    <span className="text-secondary-400">
                      {' '}
                      / {product.reorder_point}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-6 py-4">
                    {isLowStock(product) ? (
                      <Badge variant="danger" size="sm">
                        Low Stock
                      </Badge>
                    ) : (
                      <Badge variant="success" size="sm">
                        In Stock
                      </Badge>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <p className="text-sm text-secondary-500">
            Showing {(currentPage - 1) * PAGE_SIZE + 1} to{' '}
            {Math.min(currentPage * PAGE_SIZE, filteredProducts.length)} of{' '}
            {filteredProducts.length} products
          </p>
          <div className="flex gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 border rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-secondary-50"
            >
              Previous
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 border rounded text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:bg-secondary-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
