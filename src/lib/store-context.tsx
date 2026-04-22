'use client';

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  type ReactNode,
} from 'react';
import type { Store } from '@/types/database';
import { switchActiveStore } from '@/app/(dashboard)/actions';

/**
 * Value provided by the StoreContext
 */
export interface StoreContextValue {
  /** All stores owned by the user */
  stores: Store[];
  /** Currently active store (null if no stores or none selected) */
  activeStore: Store | null;
  /** Function to switch the active store */
  setActiveStore: (storeId: string) => Promise<void>;
  /** Whether a store switch is in progress */
  isLoading: boolean;
}

const StoreContext = createContext<StoreContextValue | null>(null);

/**
 * Props for the StoreProvider component
 */
export interface StoreProviderProps {
  children: ReactNode;
  /** All stores owned by the user (fetched in layout) */
  stores: Store[];
  /** Initial active store ID (from cookie) */
  initialActiveStoreId?: string;
}

/**
 * Provider component that makes store context available to children
 * 
 * @example
 * ```tsx
 * // In layout.tsx
 * <StoreProvider stores={stores} initialActiveStoreId={activeStoreId}>
 *   {children}
 * </StoreProvider>
 * ```
 */
export function StoreProvider({
  children,
  stores,
  initialActiveStoreId,
}: StoreProviderProps) {
  // Determine initial active store
  const getInitialStore = (): Store | null => {
    if (stores.length === 0) return null;
    
    // If we have an initial ID, find that store
    if (initialActiveStoreId) {
      const store = stores.find((s) => s.id === initialActiveStoreId);
      if (store) return store;
    }
    
    // Default to first store
    return stores[0];
  };

  const [activeStore, setActiveStoreState] = useState<Store | null>(
    getInitialStore
  );
  const [isLoading, setIsLoading] = useState(false);

  const setActiveStore = useCallback(
    async (storeId: string) => {
      // Find the store in our list
      const store = stores.find((s) => s.id === storeId);
      if (!store) {
        console.error('Store not found:', storeId);
        return;
      }

      // Optimistically update UI
      setActiveStoreState(store);
      setIsLoading(true);

      try {
        // Persist to cookie via server action
        const result = await switchActiveStore(storeId);
        
        if (!result.success) {
          // Revert on failure
          console.error('Failed to switch store:', result.error);
          setActiveStoreState(activeStore);
        }
      } catch (error) {
        // Revert on error
        console.error('Error switching store:', error);
        setActiveStoreState(activeStore);
      } finally {
        setIsLoading(false);
      }
    },
    [stores, activeStore]
  );

  const value = useMemo<StoreContextValue>(
    () => ({
      stores,
      activeStore,
      setActiveStore,
      isLoading,
    }),
    [stores, activeStore, setActiveStore, isLoading]
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

/**
 * Hook to access the store context
 * Must be used within a StoreProvider
 * 
 * @throws Error if used outside of StoreProvider
 * 
 * @example
 * ```tsx
 * function MyComponent() {
 *   const { activeStore, setActiveStore, stores } = useStore();
 *   
 *   return (
 *     <select
 *       value={activeStore?.id ?? ''}
 *       onChange={(e) => setActiveStore(e.target.value)}
 *     >
 *       {stores.map((store) => (
 *         <option key={store.id} value={store.id}>
 *           {store.name}
 *         </option>
 *       ))}
 *     </select>
 *   );
 * }
 * ```
 */
export function useStore(): StoreContextValue {
  const context = useContext(StoreContext);
  
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  
  return context;
}
