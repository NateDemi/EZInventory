import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Button } from '@/components/ui';
import { ReceiptUploaderWrapper } from './ReceiptUploaderWrapper';
import type { Vendor } from '@/types/database';

export default async function NewReceiptPage() {
  const supabase = await createClient();
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch vendors for optional selection
  const { data: vendorsData } = await supabase
    .from('vendors')
    .select('*')
    .eq('store_id', store.id)
    .order('name', { ascending: true });

  const vendors = (vendorsData ?? []) as Vendor[];

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-2 text-sm text-secondary-500">
        <Link href="/receipts" className="hover:text-primary-600">
          Receipts
        </Link>
        <span>/</span>
        <span className="text-secondary-900">Upload New</span>
      </div>

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Upload Receipt</h1>
          <p className="text-secondary-500">Upload a supplier receipt to update your inventory</p>
        </div>
        <Link href="/receipts">
          <Button variant="secondary">Cancel</Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Area */}
        <div className="lg:col-span-2">
          <Card title="Receipt Image">
            <ReceiptUploaderWrapper storeId={store.id} vendors={vendors} />
          </Card>
        </div>

        {/* Tips */}
        <div className="lg:col-span-1">
          <Card title="Tips for Best Results">
            <div className="space-y-4 text-sm text-secondary-600">
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-medium">
                  1
                </div>
                <p>Take a clear, well-lit photo of the entire receipt</p>
              </div>
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-medium">
                  2
                </div>
                <p>Ensure all text is legible and not cut off</p>
              </div>
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-medium">
                  3
                </div>
                <p>Flatten the receipt to avoid shadows and wrinkles</p>
              </div>
              <div className="flex gap-3">
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary-100 flex items-center justify-center text-primary-600 font-medium">
                  4
                </div>
                <p>Include item descriptions, quantities, and prices</p>
              </div>
            </div>

            <div className="mt-6 p-4 bg-secondary-50 rounded-lg">
              <p className="text-sm font-medium text-secondary-900">Supported Formats</p>
              <p className="text-sm text-secondary-500 mt-1">JPEG, PNG, WebP, PDF</p>
              <p className="text-sm text-secondary-500">Max file size: 10MB</p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
