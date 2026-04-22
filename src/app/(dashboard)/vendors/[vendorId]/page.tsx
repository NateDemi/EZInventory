import { redirect, notFound } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Badge, Button } from '@/components/ui';
import type { Vendor, VendorItemMapping, Product } from '@/types/database';

interface VendorDetailPageProps {
  params: Promise<{
    vendorId: string;
  }>;
  searchParams: Promise<{
    filter?: 'confirmed' | 'pending';
  }>;
}

export default async function VendorDetailPage({ params, searchParams }: VendorDetailPageProps) {
  const supabase = await createClient();
  const { vendorId } = await params;
  const { filter } = await searchParams;
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch vendor
  const { data: vendorData, error: vendorError } = await supabase
    .from('vendors')
    .select('*')
    .eq('id', vendorId)
    .eq('store_id', store.id)
    .single();

  if (vendorError || !vendorData) {
    notFound();
  }

  const vendor = vendorData as Vendor;

  // Fetch vendor item mappings with products
  let mappingsQuery = supabase
    .from('vendor_item_mappings')
    .select(`
      *,
      product:products(id, name, sku)
    `)
    .eq('vendor_id', vendorId)
    .eq('store_id', store.id)
    .order('is_confirmed', { ascending: false })
    .order('confidence_score', { ascending: false });

  if (filter === 'confirmed') {
    mappingsQuery = mappingsQuery.eq('is_confirmed', true);
  } else if (filter === 'pending') {
    mappingsQuery = mappingsQuery.eq('is_confirmed', false);
  }

  const { data: mappingsData } = await mappingsQuery;

  const mappings = (mappingsData ?? []) as Array<VendorItemMapping & { 
    product: { id: string; name: string; sku: string | null } | null 
  }>;

  // Count confirmed vs pending
  const confirmedCount = mappings.filter(m => m.is_confirmed).length;
  const pendingCount = mappings.filter(m => !m.is_confirmed).length;

  const formatConfidence = (score: number | null) => {
    if (score === null) return '—';
    return `${(score * 100).toFixed(0)}%`;
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Never';
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Back */}
      <div className="flex items-center gap-2 text-sm text-secondary-500">
        <Link href="/vendors" className="hover:text-primary-600">
          Vendors
        </Link>
        <span>/</span>
        <span className="text-secondary-900">{vendor.name}</span>
      </div>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">{vendor.name}</h1>
          {vendor.account_number && (
            <p className="text-secondary-500">Account: {vendor.account_number}</p>
          )}
        </div>
        <Link href="/vendors">
          <Button variant="secondary">Back to Vendors</Button>
        </Link>
      </div>

      {/* Vendor Info Card */}
      <Card title="Vendor Information">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6">
          <div>
            <label className="text-sm text-secondary-500">Name</label>
            <p className="font-medium text-secondary-900">{vendor.name}</p>
          </div>
          <div>
            <label className="text-sm text-secondary-500">Account Number</label>
            <p className="font-medium text-secondary-900">{vendor.account_number || '—'}</p>
          </div>
          <div>
            <label className="text-sm text-secondary-500">Contact Email</label>
            <p className="font-medium text-secondary-900">{vendor.contact_email || '—'}</p>
          </div>
          <div>
            <label className="text-sm text-secondary-500">Added</label>
            <p className="font-medium text-secondary-900">{formatDate(vendor.created_at)}</p>
          </div>
        </div>
      </Card>

      {/* Item Mappings */}
      <Card title="Item Mappings">
        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2 mb-4">
          <Link href={`/vendors/${vendorId}`}>
            <Button 
              variant={!filter ? 'primary' : 'secondary'} 
              size="sm"
            >
              All ({mappings.length})
            </Button>
          </Link>
          <Link href={`/vendors/${vendorId}?filter=confirmed`}>
            <Button 
              variant={filter === 'confirmed' ? 'primary' : 'secondary'} 
              size="sm"
            >
              Confirmed ({confirmedCount})
            </Button>
          </Link>
          <Link href={`/vendors/${vendorId}?filter=pending`}>
            <Button 
              variant={filter === 'pending' ? 'primary' : 'secondary'} 
              size="sm"
            >
              Pending ({pendingCount})
            </Button>
          </Link>
        </div>

        {mappings.length === 0 ? (
          <div className="text-center py-8 text-secondary-500">
            <p>No item mappings found for this vendor.</p>
            <p className="text-sm mt-1">Mappings are created when processing receipts from this vendor.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-secondary-200">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Vendor SKU</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Vendor Description</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Matched Product</th>
                  <th className="px-4 py-3 text-center text-xs font-medium uppercase text-secondary-500">Confidence</th>
                  <th className="px-4 py-3 text-center text-xs font-medium uppercase text-secondary-500">Status</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Last Used</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100">
                {mappings.map((mapping) => (
                  <tr key={mapping.id} className="hover:bg-secondary-50">
                    <td className="px-4 py-3 text-sm text-secondary-900 font-mono">
                      {mapping.vendor_sku || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {mapping.vendor_description || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm">
                      {mapping.product ? (
                        <Link 
                          href={`/inventory/${mapping.product.id}`}
                          className="text-primary-600 hover:text-primary-700"
                        >
                          {mapping.product.name}
                          {mapping.product.sku && (
                            <span className="text-secondary-400 ml-1">({mapping.product.sku})</span>
                          )}
                        </Link>
                      ) : (
                        <span className="text-secondary-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-center">
                      <span className={
                        mapping.confidence_score !== null && mapping.confidence_score >= 0.9 
                          ? 'text-success-600 font-medium' 
                          : mapping.confidence_score !== null && mapping.confidence_score >= 0.7
                          ? 'text-warning-600'
                          : 'text-secondary-500'
                      }>
                        {formatConfidence(mapping.confidence_score)}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      {mapping.is_confirmed ? (
                        <Badge variant="success" size="sm">Confirmed</Badge>
                      ) : (
                        <Badge variant="warning" size="sm">Pending</Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-500">
                      {formatDate(mapping.last_used_at)}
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
