'use client';

import { useState } from 'react';
import { Modal, Button, Input, Select, Spinner } from '@/components/ui';
import type { Product, TransactionType } from '@/types/database';

interface InventoryAdjustmentForm {
  qty_delta: number;
  transaction_type: TransactionType;
  notes?: string;
}

interface StockAdjustModalProps {
  product: Product;
  currentQty: number;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (adjustment: InventoryAdjustmentForm) => void;
}

const ADJUSTMENT_REASONS: Array<{ value: TransactionType; label: string }> = [
  { value: 'adjustment', label: 'Inventory Adjustment' },
  { value: 'shrink', label: 'Shrinkage / Loss' },
  { value: 'transfer_in', label: 'Transfer In' },
  { value: 'transfer_out', label: 'Transfer Out' },
];

export function StockAdjustModal({
  product,
  currentQty,
  isOpen,
  onClose,
  onSubmit,
}: StockAdjustModalProps) {
  const [adjustmentMode, setAdjustmentMode] = useState<'delta' | 'absolute'>('delta');
  const [quantityInput, setQuantityInput] = useState<string>('0');
  const [reason, setReason] = useState<TransactionType>('adjustment');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const calculateDelta = (): number => {
    const value = parseFloat(quantityInput) || 0;
    if (adjustmentMode === 'absolute') {
      return value - currentQty;
    }
    return value;
  };

  const newQuantity = currentQty + calculateDelta();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const delta = calculateDelta();
    if (delta === 0) return;

    setSubmitting(true);
    try {
      await onSubmit({
        qty_delta: delta,
        transaction_type: reason,
        notes: notes.trim() || undefined,
      });
      handleClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setAdjustmentMode('delta');
    setQuantityInput('0');
    setReason('adjustment');
    setNotes('');
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Adjust Stock">
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Product Info */}
        <div className="p-4 bg-secondary-50 rounded-lg">
          <p className="font-medium text-secondary-900">{product.name}</p>
          {product.sku && (
            <p className="text-sm text-secondary-500">SKU: {product.sku}</p>
          )}
          <p className="text-sm text-secondary-600 mt-2">
            Current Stock: <span className="font-semibold">{currentQty}</span>{' '}
            {product.unit_of_measure}
          </p>
        </div>

        {/* Adjustment Mode Toggle */}
        <div>
          <label className="block text-sm font-medium text-secondary-700 mb-2">
            Adjustment Mode
          </label>
          <div className="flex rounded-lg border overflow-hidden">
            <button
              type="button"
              onClick={() => {
                setAdjustmentMode('delta');
                setQuantityInput('0');
              }}
              className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                adjustmentMode === 'delta'
                  ? 'bg-primary-500 text-white'
                  : 'bg-white text-secondary-700 hover:bg-secondary-50'
              }`}
            >
              +/- Change
            </button>
            <button
              type="button"
              onClick={() => {
                setAdjustmentMode('absolute');
                setQuantityInput(String(currentQty));
              }}
              className={`flex-1 px-4 py-2 text-sm font-medium transition-colors ${
                adjustmentMode === 'absolute'
                  ? 'bg-primary-500 text-white'
                  : 'bg-white text-secondary-700 hover:bg-secondary-50'
              }`}
            >
              Set Absolute
            </button>
          </div>
        </div>

        {/* Quantity Input */}
        <div>
          <label
            htmlFor="quantity"
            className="block text-sm font-medium text-secondary-700 mb-2"
          >
            {adjustmentMode === 'delta' ? 'Quantity Change' : 'New Quantity'}
          </label>
          <div className="flex items-center gap-3">
            {adjustmentMode === 'delta' && (
              <>
                <button
                  type="button"
                  onClick={() => setQuantityInput(String(parseFloat(quantityInput || '0') - 1))}
                  className="p-2 border rounded-lg hover:bg-secondary-50"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
                  </svg>
                </button>
              </>
            )}
            <Input
              id="quantity"
              type="number"
              value={quantityInput}
              onChange={(e) => setQuantityInput(e.target.value)}
              className="flex-1 text-center text-lg"
            />
            {adjustmentMode === 'delta' && (
              <button
                type="button"
                onClick={() => setQuantityInput(String(parseFloat(quantityInput || '0') + 1))}
                className="p-2 border rounded-lg hover:bg-secondary-50"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
              </button>
            )}
          </div>
          {/* Preview */}
          <p className="text-sm text-secondary-500 mt-2 text-center">
            New stock level:{' '}
            <span
              className={`font-semibold ${
                newQuantity < 0 ? 'text-danger-600' : 'text-secondary-900'
              }`}
            >
              {newQuantity}
            </span>{' '}
            {product.unit_of_measure}
            {calculateDelta() !== 0 && (
              <span
                className={
                  calculateDelta() > 0 ? 'text-success-600' : 'text-danger-600'
                }
              >
                {' '}
                ({calculateDelta() > 0 ? '+' : ''}
                {calculateDelta()})
              </span>
            )}
          </p>
        </div>

        {/* Reason */}
        <div>
          <label
            htmlFor="reason"
            className="block text-sm font-medium text-secondary-700 mb-2"
          >
            Reason
          </label>
          <Select
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value as TransactionType)}
            options={ADJUSTMENT_REASONS}
          />
        </div>

        {/* Notes */}
        <div>
          <label
            htmlFor="notes"
            className="block text-sm font-medium text-secondary-700 mb-2"
          >
            Notes (optional)
          </label>
          <textarea
            id="notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="block w-full rounded-lg border border-secondary-300 px-3 py-2 text-secondary-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            placeholder="Add any additional notes..."
          />
        </div>

        {/* Actions */}
        <div className="flex gap-3 pt-4 border-t">
          <Button
            type="submit"
            disabled={calculateDelta() === 0 || newQuantity < 0 || submitting}
            className="flex-1"
          >
            {submitting ? (
              <>
                <Spinner size="sm" className="mr-2" />
                Saving...
              </>
            ) : (
              'Save Adjustment'
            )}
          </Button>
          <Button type="button" variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Modal>
  );
}
