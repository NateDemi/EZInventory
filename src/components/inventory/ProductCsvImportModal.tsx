'use client';

import { useState, useRef } from 'react';
import { Modal, Button, Spinner } from '@/components/ui';

interface ImportResult {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; error: string }>;
}

interface ProductCsvImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  storeId: string;
}

export function ProductCsvImportModal({ isOpen, onClose, onSuccess, storeId }: ProductCsvImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      if (!selectedFile.name.endsWith('.csv')) {
        setError('Please select a CSV file');
        return;
      }
      setFile(selectedFile);
      setError(null);
      setResult(null);
    }
  };

  const handleImport = async () => {
    if (!file) return;
    
    setLoading(true);
    setError(null);
    
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('store_id', storeId);
      
      const response = await fetch('/api/products/import', {
        method: 'POST',
        body: formData,
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        throw new Error(data.error || 'Import failed');
      }
      
      setResult(data.result);
      
      // If any products were created or updated, trigger refresh
      if (data.result.created > 0 || data.result.updated > 0) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setFile(null);
    setError(null);
    setResult(null);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Import Products from CSV">
      <div className="space-y-4">
        {/* File upload area */}
        <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv"
            onChange={handleFileChange}
            className="hidden"
          />
          {file ? (
            <div>
              <p className="text-sm text-gray-600">Selected file:</p>
              <p className="font-medium">{file.name}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="mt-2"
              >
                Change file
              </Button>
            </div>
          ) : (
            <div>
              <p className="text-gray-500 mb-2">
                Drop a CSV file here or click to browse
              </p>
              <Button
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                Select CSV File
              </Button>
            </div>
          )}
        </div>

        {/* Expected format info */}
        <div className="bg-gray-50 rounded p-3 text-sm text-gray-600">
          <p className="font-medium mb-1">Expected CSV columns:</p>
          <p>name (required), sku, upc, category, price, cost, unit_name, stock_count</p>
        </div>

        {/* Error display */}
        {error && (
          <div className="bg-red-50 text-red-700 p-3 rounded text-sm">
            {error}
          </div>
        )}

        {/* Result display */}
        {result && (
          <div className="bg-green-50 p-3 rounded text-sm">
            <p className="font-medium text-green-800 mb-2">Import Complete</p>
            <ul className="text-green-700 space-y-1">
              <li>Total rows: {result.total}</li>
              <li>Created: {result.created}</li>
              <li>Updated: {result.updated}</li>
              <li>Skipped: {result.skipped}</li>
            </ul>
            {result.errors.length > 0 && (
              <div className="mt-2 text-red-600">
                <p className="font-medium">Errors:</p>
                <ul className="list-disc list-inside">
                  {result.errors.slice(0, 5).map((err, i) => (
                    <li key={i}>Row {err.row}: {err.error}</li>
                  ))}
                  {result.errors.length > 5 && (
                    <li>...and {result.errors.length - 5} more</li>
                  )}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex justify-end gap-2 pt-4">
          <Button variant="secondary" onClick={handleClose} disabled={loading}>
            {result ? 'Close' : 'Cancel'}
          </Button>
          {!result && (
            <Button onClick={handleImport} disabled={!file || loading}>
              {loading ? <Spinner size="sm" /> : 'Import'}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
