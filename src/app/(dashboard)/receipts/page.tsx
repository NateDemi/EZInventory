import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Badge, Button } from '@/components/ui';
import type { Receipt, Vendor, ReceiptStatus } from '@/types/database';

interface ReceiptsPageProps {
  searchParams: Promise<{
    status?: ReceiptStatus;
  }>;
}

export default async function ReceiptsPage({ searchParams }: ReceiptsPageProps) {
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

  // Build query for receipts with vendor and line item count
  let query = supabase
    .from('receipts')
    .select(`
      *,
      vendor:vendors(name),
      receipt_line_items(count)
    `)
    .eq('store_id', store.id)
    .order('created_at', { ascending: false });

  // Apply status filter if provided
  if (params.status) {
    query = query.eq('status', params.status);
  }

  const { data: receiptsData, error } = await query;

  if (error) {
    console.error('Error fetching receipts:', error);
  }

  const receipts = (receiptsData ?? []) as Array<Receipt & { 
    vendor: { name: string } | null;
    receipt_line_items: { count: number }[];
  }>;

  // Status counts for filters
  const { count: pendingOcrCount } = await supabase
    .from('receipts')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', store.id)
    .eq('status', 'pending_ocr');

  const { count: pendingReviewCount } = await supabase
    .from('receipts')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', store.id)
    .eq('status', 'pending_review');

  const { count: approvedCount } = await supabase
    .from('receipts')
    .select('*', { count: 'exact', head: true })
    .eq('store_id', store.id)
    .eq('status', 'approved');

  const getStatusBadge = (
    status: ReceiptStatus, 
    rawOcrJson: Record<string, unknown> | null
  ) => {
    // Check for OCR failure: pending_ocr with error in raw_ocr_json
    const ocrError = rawOcrJson?.error as string | undefined;
    const hasOcrError = status === 'pending_ocr' && !!ocrError;

    if (hasOcrError) {
      return (
        <span 
          className="group relative inline-flex"
          title={`OCR Error: ${ocrError}`}
        >
          <Badge variant="danger">OCR Failed</Badge>
          <span className="hidden group-hover:block absolute left-0 top-full mt-1 z-10 px-2 py-1 text-xs text-white bg-secondary-900 rounded shadow-lg whitespace-nowrap max-w-xs truncate">
            {ocrError}
          </span>
        </span>
      );
    }

    switch (status) {
      case 'pending_ocr':
        return <Badge variant="warning">Processing</Badge>;
      case 'pending_review':
        return <Badge variant="info">Needs Review</Badge>;
      case 'approved':
        return <Badge variant="success">Approved</Badge>;
      case 'rejected':
        return <Badge variant="default">Rejected</Badge>;
      default:
        return <Badge variant="default">{status}</Badge>;
    }
  };

  const formatDate = (dateStr: string) => {
    return new Date(dateStr).toLocaleDateString('en-US', {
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Receipts</h1>
          <p className="text-secondary-500">Manage supplier receipts and inventory updates</p>
        </div>
        <Link href="/receipts/new">
          <Button>Upload Receipt</Button>
        </Link>
      </div>

      {/* Status Filters */}
      <div className="flex flex-wrap gap-2">
        <Link href="/receipts">
          <Button 
            variant={!params.status ? 'primary' : 'secondary'} 
            size="sm"
          >
            All ({receipts.length})
          </Button>
        </Link>
        <Link href="/receipts?status=pending_ocr">
          <Button 
            variant={params.status === 'pending_ocr' ? 'primary' : 'secondary'} 
            size="sm"
          >
            Processing ({pendingOcrCount ?? 0})
          </Button>
        </Link>
        <Link href="/receipts?status=pending_review">
          <Button 
            variant={params.status === 'pending_review' ? 'primary' : 'secondary'} 
            size="sm"
          >
            Needs Review ({pendingReviewCount ?? 0})
          </Button>
        </Link>
        <Link href="/receipts?status=approved">
          <Button 
            variant={params.status === 'approved' ? 'primary' : 'secondary'} 
            size="sm"
          >
            Approved ({approvedCount ?? 0})
          </Button>
        </Link>
      </div>

      {/* Receipts Table */}
      <Card>
        {receipts.length === 0 ? (
          <div className="text-center py-12">
            <svg
              className="h-12 w-12 mx-auto text-secondary-400 mb-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"
              />
            </svg>
            <p className="text-secondary-600 font-medium">No receipts found</p>
            <p className="text-secondary-500 text-sm mt-1">Upload a receipt to get started</p>
            <Link href="/receipts/new" className="mt-4 inline-block">
              <Button>Upload Receipt</Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-secondary-200">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Date</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Vendor</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Status</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Items</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Total</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100">
                {receipts.map((receipt) => (
                  <tr key={receipt.id} className="hover:bg-secondary-50">
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {receipt.receipt_date ? formatDate(receipt.receipt_date) : formatDate(receipt.created_at)}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {receipt.vendor?.name || '—'}
                    </td>
                    <td className="px-4 py-3">
                      {getStatusBadge(receipt.status, receipt.raw_ocr_json)}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900 text-right">
                      {receipt.receipt_line_items?.[0]?.count ?? 0}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900 text-right font-medium">
                      {formatCurrency(receipt.total_amount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/receipts/${receipt.id}`}>
                        <Button variant="secondary" size="sm">
                          {receipt.status === 'pending_review' ? 'Review' : 'View'}
                        </Button>
                      </Link>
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
