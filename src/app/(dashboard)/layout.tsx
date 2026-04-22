import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getAllUserStores } from '@/lib/supabase/queries';
import { getActiveStoreId } from '@/lib/store-cookie';
import { StoreProvider } from '@/lib/store-context';
import { DashboardShell } from './DashboardShell';
import type { Profile } from '@/types/database';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  // Get authenticated user
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Get user profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (!profile) {
    // Profile should be created automatically via trigger, but handle edge case
    redirect('/login');
  }

  // Get all stores for the user
  const stores = await getAllUserStores(supabase);

  // Read active store ID from cookies
  const cookieStore = await cookies();
  const activeStoreIdFromCookie = getActiveStoreId(cookieStore);

  // Determine initial active store:
  // - Use cookie value if it's a valid store ID that exists in user's stores
  // - Otherwise default to first store (if any)
  let initialActiveStoreId: string | undefined;
  if (activeStoreIdFromCookie && stores.some((s) => s.id === activeStoreIdFromCookie)) {
    initialActiveStoreId = activeStoreIdFromCookie;
  } else if (stores.length > 0) {
    initialActiveStoreId = stores[0].id;
  }

  // Get the active store for display in DashboardShell
  const activeStore = stores.find((s) => s.id === initialActiveStoreId);

  return (
    <StoreProvider stores={stores} initialActiveStoreId={initialActiveStoreId}>
      <DashboardShell
        user={profile as Profile}
        storeName={activeStore?.name}
      >
        {children}
      </DashboardShell>
    </StoreProvider>
  );
}
