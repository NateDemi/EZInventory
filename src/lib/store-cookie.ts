import { cookies } from 'next/headers';
import type { ReadonlyRequestCookies } from 'next/dist/server/web/spec-extension/adapters/request-cookies';

/**
 * Cookie name for storing the active store ID
 */
export const ACTIVE_STORE_COOKIE_NAME = 'active-store-id';

/**
 * Cookie max age in seconds (30 days)
 */
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * Read the active store ID from cookies
 * 
 * @param cookieStore - ReadonlyRequestCookies from next/headers
 * @returns The active store ID or undefined if not set
 */
export function getActiveStoreId(
  cookieStore: ReadonlyRequestCookies
): string | undefined {
  const cookie = cookieStore.get(ACTIVE_STORE_COOKIE_NAME);
  return cookie?.value;
}

/**
 * Set the active store cookie
 * For use in Server Actions or API routes
 * 
 * @param storeId - The store ID to set as active
 */
export async function setActiveStoreCookie(storeId: string): Promise<void> {
  const cookieStore = await cookies();
  
  cookieStore.set(ACTIVE_STORE_COOKIE_NAME, storeId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });
}

/**
 * Clear the active store cookie
 * For use when logging out or when store is deleted
 */
export async function clearActiveStoreCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(ACTIVE_STORE_COOKIE_NAME);
}
