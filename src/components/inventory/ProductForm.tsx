'use client';

import { useState } from 'react';
import { Input, Select, Button } from '@/components/ui';

export interface ProductFormData {
  name: string;
  sku?: string;
  upc?: string;
  category?: string;
  unit_cost?: number;
  retail_price?: number;
  unit_of_measure: string;
  reorder_point: number;
  reorder_qty: number;
  initial_qty?: number;
}

interface ProductFormProps {
  onSubmit: (data: ProductFormData) => Promise<void>;
  onCancel: () => void;
  loading?: boolean;
  error?: string | null;
}

const UNIT_OF_MEASURE_OPTIONS = [
  { value: 'EA', label: 'Each' },
  { value: 'LB', label: 'Pound' },
  { value: 'OZ', label: 'Ounce' },
  { value: 'KG', label: 'Kilogram' },
  { value: 'L', label: 'Liter' },
  { value: 'GAL', label: 'Gallon' },
];

export function ProductForm({
  onSubmit,
  onCancel,
  loading = false,
  error,
}: ProductFormProps) {
  const [formData, setFormData] = useState<ProductFormData>({
    name: '',
    sku: '',
    upc: '',
    category: '',
    unit_cost: undefined,
    retail_price: undefined,
    unit_of_measure: 'EA',
    reorder_point: 0,
    reorder_qty: 0,
    initial_qty: undefined,
  });
  const [validationError, setValidationError] = useState<string | null>(null);

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target;
    
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'number' ? (value === '' ? undefined : parseFloat(value)) : value,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    // Client-side validation
    if (!formData.name.trim()) {
      setValidationError('Product name is required');
      return;
    }

    // Clean up form data before submission
    const submitData: ProductFormData = {
      ...formData,
      name: formData.name.trim(),
      sku: formData.sku?.trim() || undefined,
      upc: formData.upc?.trim() || undefined,
      category: formData.category?.trim() || undefined,
    };

    await onSubmit(submitData);
  };

  const displayError = validationError || error;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {displayError && (
        <div className="p-3 bg-danger-50 border border-danger-200 rounded-md">
          <p className="text-sm text-danger-700">{displayError}</p>
        </div>
      )}

      <Input
        label="Product Name"
        name="name"
        value={formData.name}
        onChange={handleChange}
        required
        disabled={loading}
        placeholder="Enter product name"
      />

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="SKU"
          name="sku"
          value={formData.sku || ''}
          onChange={handleChange}
          disabled={loading}
          placeholder="Optional"
        />
        <Input
          label="UPC/Barcode"
          name="upc"
          value={formData.upc || ''}
          onChange={handleChange}
          disabled={loading}
          placeholder="Optional"
        />
      </div>

      <Input
        label="Category"
        name="category"
        value={formData.category || ''}
        onChange={handleChange}
        disabled={loading}
        placeholder="Optional"
      />

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Unit Cost ($)"
          name="unit_cost"
          type="number"
          step="0.01"
          min="0"
          value={formData.unit_cost ?? ''}
          onChange={handleChange}
          disabled={loading}
          placeholder="0.00"
        />
        <Input
          label="Retail Price ($)"
          name="retail_price"
          type="number"
          step="0.01"
          min="0"
          value={formData.retail_price ?? ''}
          onChange={handleChange}
          disabled={loading}
          placeholder="0.00"
        />
      </div>

      <Select
        label="Unit of Measure"
        name="unit_of_measure"
        value={formData.unit_of_measure}
        onChange={handleChange}
        options={UNIT_OF_MEASURE_OPTIONS}
        disabled={loading}
      />

      <div className="grid grid-cols-2 gap-4">
        <Input
          label="Reorder Point"
          name="reorder_point"
          type="number"
          min="0"
          value={formData.reorder_point}
          onChange={handleChange}
          disabled={loading}
        />
        <Input
          label="Reorder Quantity"
          name="reorder_qty"
          type="number"
          min="0"
          value={formData.reorder_qty}
          onChange={handleChange}
          disabled={loading}
        />
      </div>

      <Input
        label="Starting Stock Quantity"
        name="initial_qty"
        type="number"
        min="0"
        value={formData.initial_qty ?? ''}
        onChange={handleChange}
        disabled={loading}
        placeholder="Optional"
      />

      <div className="flex justify-end gap-3 pt-4 border-t border-secondary-200">
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={loading}
        >
          Cancel
        </Button>
        <Button type="submit" loading={loading}>
          Create Product
        </Button>
      </div>
    </form>
  );
}
