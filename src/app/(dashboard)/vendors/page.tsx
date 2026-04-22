import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getCurrentStore } from '@/lib/supabase/queries';
import { Card, Button } from '@/components/ui';
import type { Vendor } from '@/types/database';

export default async function VendorsPage() {
  const supabase = await createClient();
  
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    redirect('/login');
  }

  const store = await getCurrentStore(user.id);
  if (!store) {
    redirect('/register');
  }

  // Fetch vendors with receipt count and mapping count
  const { data: vendorsData, error } = await supabase
    .from('vendors')
    .select(`
      *,
      receipts(count),
      vendor_item_mappings(count)
    `)
    .eq('store_id', store.id)
    .order('name', { ascending: true });

  if (error) {
    console.error('Error fetching vendors:', error);
  }

  const vendors = (vendorsData ?? []) as Array<Vendor & { 
    receipts: { count: number }[];
    vendor_item_mappings: { count: number }[];
  }>;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Vendors</h1>
          <p className="text-secondary-500">Manage your supplier vendors</p>
        </div>
        <Button variant="secondary" disabled>
          + Add Vendor
        </Button>
      </div>

      {/* Vendors Table */}
      <Card>
        {vendors.length === 0 ? (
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
                d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4"
              />
            </svg>
            <p className="text-secondary-600 font-medium">No vendors found</p>
            <p className="text-secondary-500 text-sm mt-1">Vendors are created automatically when processing receipts</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-secondary-200">
              <thead>
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Name</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Account #</th>
                  <th className="px-4 py-3 text-left text-xs font-medium uppercase text-secondary-500">Contact</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Receipts</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Mappings</th>
                  <th className="px-4 py-3 text-right text-xs font-medium uppercase text-secondary-500">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-secondary-100">
                {vendors.map((vendor) => (
                  <tr key={vendor.id} className="hover:bg-secondary-50">
                    <td className="px-4 py-3">
                      <Link href={`/vendors/${vendor.id}`} className="font-medium text-primary-600 hover:text-primary-700">
                        {vendor.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {vendor.account_number || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900">
                      {vendor.contact_email || '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900 text-right">
                      {vendor.receipts?.[0]?.count ?? 0}
                    </td>
                    <td className="px-4 py-3 text-sm text-secondary-900 text-right">
                      {vendor.vendor_item_mappings?.[0]?.count ?? 0}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/vendors/${vendor.id}`}>
                        <Button variant="secondary" size="sm">
                          View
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
