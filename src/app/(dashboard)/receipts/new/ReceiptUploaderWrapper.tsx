'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ReceiptUploader } from '@/components/receipts/ReceiptUploader';
import { Select } from '@/components/ui';
import type { Vendor } from '@/types/database';

interface ReceiptUploaderWrapperProps {
  storeId: string;
  vendors: Vendor[];
}

export function ReceiptUploaderWrapper({ storeId, vendors }: ReceiptUploaderWrapperProps) {
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  const handleUploadComplete = (receiptId: string) => {
    router.push(`/receipts/${receiptId}`);
  };

  const handleError = (errorMessage: string) => {
    setError(errorMessage);
  };

  return (
    <div className="space-y-6">
      {/* Vendor Selection */}
      {vendors.length > 0 && (
        <div>
          <Select
            label="Vendor (Optional)"
            value={selectedVendorId}
            onChange={(e) => setSelectedVendorId(e.target.value)}
            options={[
              { value: '', label: 'Select a vendor...' },
              ...vendors.map((vendor) => ({
                value: vendor.id,
                label: vendor.name,
              })),
            ]}
          />
          <p className="text-xs text-secondary-500 mt-1">
            Pre-selecting a vendor can improve matching accuracy
          </p>
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="p-4 bg-danger-50 border border-danger-200 rounded-lg">
          <p className="text-sm text-danger-600">{error}</p>
        </div>
      )}

      {/* Receipt Uploader */}
      <ReceiptUploader
        storeId={storeId}
        onUploadComplete={handleUploadComplete}
        onError={handleError}
      />
    </div>
  );
}
