'use server';

import { createClient } from '@/lib/supabase/server';
import { getStoreById, createStoreWithClient } from '@/lib/supabase/queries';
import { setActiveStoreCookie } from '@/lib/store-cookie';
import type { Store } from '@/types/database';

/**
 * Server action to switch the active store
 * Validates that the user owns the store before setting the cookie
 * 
 * @param storeId - The store ID to switch to
 * @returns Object with success status and optional error message
 */
export async function switchActiveStore(
  storeId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient();
    
    // Verify the user owns this store
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const store = await getStoreById(supabase as any, storeId);
    
    if (!store) {
      return {
        success: false,
        error: 'Store not found or you do not have access to this store',
      };
    }
    
    // Set the active store cookie
    await setActiveStoreCookie(storeId);
    
    return { success: true };
  } catch (error) {
    console.error('Error switching active store:', error);
    return {
      success: false,
      error: 'Failed to switch store. Please try again.',
    };
  }
}

/**
 * Server action to create a new store
 * 
 * @param formData - Form data containing store name and optional timezone
 * @returns Object with success status, the created store, or an error message
 */
export async function createNewStore(
  formData: FormData
): Promise<{ success: boolean; store?: Store; error?: string }> {
  try {
    const name = formData.get('name') as string;
    const timezone = formData.get('timezone') as string | null;

    // Validate store name
    if (!name || name.trim() === '') {
      return {
        success: false,
        error: 'Store name is required',
      };
    }

    const supabase = await createClient();
    
    // Create the store
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const store = await createStoreWithClient(supabase as any, {
      name: name.trim(),
      ...(timezone && { timezone }),
    });
    
    // Set the new store as active
    await setActiveStoreCookie(store.id);
    
    return { success: true, store };
  } catch (error) {
    console.error('Error creating store:', error);
    return {
      success: false,
      error: 'Failed to create store. Please try again.',
    };
  }
}
