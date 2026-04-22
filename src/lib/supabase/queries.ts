import { createClient } from './server';
import { createClient as createBrowserClient } from './client';
import type { Store, StoreInsert } from '@/types/database';

/**
 * Type for Supabase client parameter
 * Using generic object type to accept clients with different schemas
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type SupabaseClientParam = { auth: any; from: (table: string) => any };

// ============================================================
// LEGACY FUNCTIONS (Single-store assumption)
// ============================================================

/**
 * Get all stores owned by a user
 */
export async function getStoresByOwner(userId: string): Promise<Store[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

/**
 * Get the first (current) store for a user, or null if none exists
 * 
 * @deprecated This function assumes a single store per user. Use getAllUserStores() 
 * or getStoreById() for multi-store support. This function is kept for backwards 
 * compatibility during migration.
 */
export async function getCurrentStore(userId: string): Promise<Store | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      // No rows returned
      return null;
    }
    throw error;
  }

  return data;
}

/**
 * Create a new store (client-side)
 * Used during onboarding after user signup
 * 
 * @deprecated Use createStoreWithClient() for multi-store support with explicit client passing.
 */
export async function createStore(
  owner_id: string,
  name: string,
  timezone?: string
): Promise<Store> {
  const supabase = createBrowserClient();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from('stores') as any)
    .insert({
      owner_id,
      name,
      ...(timezone && { timezone }),
    })
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data as Store;
}

// ============================================================
// MULTI-STORE FUNCTIONS
// ============================================================

/**
 * Input data for creating a new store
 */
export interface CreateStoreInput {
  name: string;
  timezone?: string;
}

/**
 * Get all stores owned by the authenticated user
 * 
 * @param supabase - Supabase client instance
 * @returns Array of stores (empty if user has no stores)
 */
export async function getAllUserStores(
  supabase: SupabaseClientParam
): Promise<Store[]> {
  // Get the authenticated user
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  
  if (authError || !user) {
    throw new Error('User not authenticated');
  }

  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return (data as Store[]) ?? [];
}

/**
 * Get a specific store by ID, verifying ownership
 * 
 * @param supabase - Supabase client instance
 * @param storeId - The store ID to fetch
 * @returns The store if found and owned by user, null otherwise
 */
export async function getStoreById(
  supabase: SupabaseClientParam,
  storeId: string
): Promise<Store | null> {
  // Get the authenticated user
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  
  if (authError || !user) {
    throw new Error('User not authenticated');
  }

  // RLS policy should enforce ownership, but we also explicitly filter by owner_id
  // to ensure the user can only access their own stores
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('id', storeId)
    .eq('owner_id', user.id)
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      // No rows returned - store doesn't exist or user doesn't own it
      return null;
    }
    throw error;
  }

  return data as Store;
}

/**
 * Create a new store for the authenticated user
 * 
 * @param supabase - Supabase client instance
 * @param storeData - Store data (name required, timezone optional)
 * @returns The created store
 */
export async function createStoreWithClient(
  supabase: SupabaseClientParam,
  storeData: CreateStoreInput
): Promise<Store> {
  // Get the authenticated user
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  
  if (authError || !user) {
    throw new Error('User not authenticated');
  }

  const insertData: StoreInsert = {
    owner_id: user.id,
    name: storeData.name,
    ...(storeData.timezone && { timezone: storeData.timezone }),
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase.from('stores') as any)
    .insert(insertData)
    .select()
    .single();

  if (error) {
    throw error;
  }

  return data as Store;
}

/**
 * Verify that the authenticated user owns a specific store
 * 
 * This is a convenience wrapper around getStoreById that makes the intent
 * clearer in API routes. It returns the store if the user owns it, null otherwise.
 * 
 * @param supabase - Supabase client instance
 * @param storeId - The store ID to verify ownership of
 * @returns The store if found and owned by user, null otherwise
 */
export async function verifyStoreOwnership(
  supabase: SupabaseClientParam,
  storeId: string
): Promise<Store | null> {
  return getStoreById(supabase, storeId);
}
