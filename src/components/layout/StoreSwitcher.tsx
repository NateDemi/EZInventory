'use client';

import { useState, useRef, useEffect } from 'react';
import { Store as StoreIcon, ChevronDown, Check, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStore } from '@/lib/store-context';
import Link from 'next/link';

/**
 * StoreSwitcher component - Dropdown for switching between user's stores
 * 
 * Displays the active store name and provides a dropdown to switch stores.
 * Handles edge cases: no stores, single store, multiple stores.
 */
export function StoreSwitcher() {
  const { stores, activeStore, setActiveStore, isLoading } = useStore();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Close dropdown on escape key
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    }

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, []);

  const handleStoreSelect = async (storeId: string) => {
    if (storeId === activeStore?.id) {
      setIsOpen(false);
      return;
    }
    await setActiveStore(storeId);
    setIsOpen(false);
  };

  // No stores case
  if (stores.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-lg border border-dashed border-secondary-300 bg-secondary-50 px-3 py-2">
        <StoreIcon className="h-4 w-4 text-secondary-400" />
        <span className="text-sm text-secondary-500">No stores</span>
        <Link
          href="/settings"
          className="ml-1 text-sm font-medium text-primary hover:text-primary-600"
        >
          Create one
        </Link>
      </div>
    );
  }

  // Single store case - just display, no dropdown
  if (stores.length === 1) {
    return (
      <div className="flex items-center gap-2 rounded-lg bg-secondary-100 px-3 py-2">
        <StoreIcon className="h-4 w-4 text-secondary-600" />
        <span className="text-sm font-medium text-secondary-900 truncate max-w-[150px]">
          {activeStore?.name || 'My Store'}
        </span>
      </div>
    );
  }

  // Multiple stores - show dropdown
  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        disabled={isLoading}
        className={cn(
          'flex items-center gap-2 rounded-lg border border-secondary-200 bg-white px-3 py-2 text-left shadow-sm transition-colors',
          'hover:bg-secondary-50 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2',
          'disabled:cursor-wait disabled:opacity-70',
          isOpen && 'ring-2 ring-primary ring-offset-2'
        )}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-label="Select store"
      >
        <StoreIcon className="h-4 w-4 text-secondary-600" />
        <span className="text-sm font-medium text-secondary-900 truncate max-w-[150px]">
          {isLoading ? 'Switching...' : activeStore?.name || 'Select Store'}
        </span>
        <ChevronDown
          className={cn(
            'h-4 w-4 text-secondary-400 transition-transform duration-200',
            isOpen && 'rotate-180'
          )}
        />
      </button>

      {/* Dropdown menu */}
      {isOpen && (
        <div
          className={cn(
            'absolute left-0 z-50 mt-1 w-56 origin-top-left rounded-lg border border-secondary-200 bg-white py-1 shadow-lg',
            'animate-in fade-in-0 zoom-in-95 duration-100'
          )}
          role="listbox"
          aria-label="Available stores"
        >
          <div className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-secondary-500">
            Your Stores
          </div>
          
          {stores.map((store) => {
            const isActive = store.id === activeStore?.id;
            
            return (
              <button
                key={store.id}
                type="button"
                onClick={() => handleStoreSelect(store.id)}
                disabled={isLoading}
                className={cn(
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors',
                  'hover:bg-secondary-50 focus:bg-secondary-50 focus:outline-none',
                  'disabled:cursor-wait disabled:opacity-70',
                  isActive && 'bg-primary-50 text-primary-700'
                )}
                role="option"
                aria-selected={isActive}
              >
                <StoreIcon className={cn(
                  'h-4 w-4',
                  isActive ? 'text-primary-600' : 'text-secondary-400'
                )} />
                <span className="flex-1 truncate">{store.name}</span>
                {isActive && (
                  <Check className="h-4 w-4 text-primary-600" />
                )}
              </button>
            );
          })}

          {/* Divider and create new store link */}
          <div className="my-1 border-t border-secondary-200" />
          <Link
            href="/settings"
            className="flex items-center gap-2 px-3 py-2 text-sm text-secondary-600 hover:bg-secondary-50"
            onClick={() => setIsOpen(false)}
          >
            <Plus className="h-4 w-4" />
            <span>Create new store</span>
          </Link>
        </div>
      )}
    </div>
  );
}
