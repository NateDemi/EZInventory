import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Badge, Button } from '@/components/ui';
import { ReceiptReviewClient } from './ReceiptReviewClient';
import type { Receipt, ReceiptLineItem, Product, ReceiptStatus } from '@/types/database';

// Force dynamic rendering to always fetch fresh data (no caching)
export const dynamic = 'force-dynamic';

interface ReceiptDetailPageProps {
  params: Promise<{
    receiptId: string;
  }>;
}

export default async function ReceiptDetailPage({ params }: ReceiptDetailPageProps) {
  const supabase = await createClient();
  const { receiptId } = await params;
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch receipt with vendor
  const { data: receiptData, error: receiptError } = await supabase
    .from('receipts')
    .select(`
      *,
      vendor:vendors(name)
    `)
    .eq('id', receiptId)
    .eq('store_id', store.id)
    .single();

  if (receiptError || !receiptData) {
    notFound();
  }

  const receipt = receiptData as Receipt & { vendor: { name: string } | null };

  // Fetch line items with matched products
  const { data: lineItemsData } = await supabase
    .from('receipt_line_items')
    .select(`
      *,
      product:products(id, name, sku)
    `)
    .eq('receipt_id', receiptId)
    .order('created_at', { ascending: true });

  const lineItems = (lineItemsData ?? []) as Array<ReceiptLineItem & { 
    product: { id: string; name: string; sku: string | null } | null 
  }>;

  // Fetch all products for matching dropdown
  const { data: productsData } = await supabase
    .from('products')
    .select('*')
    .eq('store_id', store.id)
    .eq('is_active', true)
    .order('name', { ascending: true });

  const products = (productsData ?? []) as Product[];

  // Calculate summary stats
  const totalItems = lineItems.length;
  const matchedItems = lineItems.filter(li => li.match_status === 'confirmed' || li.match_status === 'auto_matched').length;
  const needsReviewItems = lineItems.filter(li => li.match_status === 'unmatched' || li.match_status === 'auto_matched').length;

  const getStatusBadge = (status: ReceiptStatus) => {
    switch (status) {
      case 'pending_ocr':
        return <Badge variant="warning">Processing OCR</Badge>;
      case 'pending_review':
        return <Badge variant="info">Needs Review</Badge>;
      case 'approved':
        return <Badge variant="success">Approved</Badge>;
      case 'rejected':
        return <Badge variant="danger">Rejected</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatCurrency = (amount: number | null) => {
    if (amount === null) return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  // Get image URL from storage
  const getImageUrl = () => {
    if (!receipt.image_storage_path) return null;
    const { data } = supabase.storage
      .from('receipts')
      .getPublicUrl(receipt.image_storage_path);
    return data.publicUrl;
  };

  const imageUrl = getImageUrl();

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-2 text-sm text-secondary-500">
        <Link href="/receipts" className="hover:text-primary-600">
          Receipts
        </Link>
        <span>/</span>
        <span className="text-secondary-900">Receipt Details</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-secondary-900">
              {receipt.vendor?.name || 'Unknown Vendor'}
            </h1>
            {getStatusBadge(receipt.status)}
          </div>
          <p className="text-secondary-500 mt-1">
            {formatDate(receipt.receipt_date || receipt.created_at)}
          </p>
        </div>
        <Link href="/receipts">
          <Button variant="secondary">Back to Receipts</Button>
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card>
          <div className="text-center">
            <p className="text-3xl font-bold text-secondary-900">{totalItems}</p>
            <p className="text-sm text-secondary-500">Total Items</p>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <p className="text-3xl font-bold text-success-600">{matchedItems}</p>
            <p className="text-sm text-secondary-500">Matched</p>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <p className="text-3xl font-bold text-warning-600">{needsReviewItems}</p>
            <p className="text-sm text-secondary-500">Needs Review</p>
          </div>
        </Card>
        <Card>
          <div className="text-center">
            <p className="text-3xl font-bold text-secondary-900">{formatCurrency(receipt.total_amount)}</p>
            <p className="text-sm text-secondary-500">Total Amount</p>
          </div>
        </Card>
      </div>

      {/* Main Content */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Receipt Image */}
        <div className="lg:col-span-1">
          <Card title="Receipt Image">
            {imageUrl ? (
              <div className="relative">
                <img 
                  src={imageUrl} 
                  alt="Receipt" 
                  className="w-full rounded-lg border border-secondary-200"
                />
              </div>
            ) : (
              <div className="text-center py-12 text-secondary-500">
                <svg
                  className="h-12 w-12 mx-auto mb-3 text-secondary-400"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
                <p>No image available</p>
              </div>
            )}
          </Card>
        </div>

        {/* Line Items Review */}
        <div className="lg:col-span-2">
          <ReceiptReviewClient
            receipt={receipt}
            lineItems={lineItems}
            products={products}
          />
        </div>
      </div>
    </div>
  );
}
