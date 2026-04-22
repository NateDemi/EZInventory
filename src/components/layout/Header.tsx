'use client';

import { Menu, Bell, User } from 'lucide-react';
import type { Profile } from '@/types/database';

interface HeaderProps {
  user: Profile;
  storeName?: string;
  onMenuToggle?: () => void;
  storeSwitcher?: React.ReactNode;
}

export function Header({ user, storeName, onMenuToggle, storeSwitcher }: HeaderProps) {
  const initials = user.full_name
    ? user.full_name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : user.email.slice(0, 2).toUpperCase();

  return (
    <header className="flex h-16 items-center justify-between border-b border-secondary-200 bg-white px-4 lg:px-6">
      {/* Left section */}
      <div className="flex items-center gap-4">
        {/* Mobile menu button */}
        <button
          onClick={onMenuToggle}
          className="rounded-lg p-2 text-secondary-500 hover:bg-secondary-100 lg:hidden"
          aria-label="Toggle menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        {/* Store name (mobile only when no switcher) */}
        {!storeSwitcher && (
          <h1 className="text-lg font-semibold text-secondary-900 lg:hidden">
            {storeName || 'Inventory Tracker'}
          </h1>
        )}
      </div>

      {/* Center section - Store Switcher (desktop) */}
      {storeSwitcher && (
        <div className="hidden lg:flex lg:flex-1 lg:justify-center">
          {storeSwitcher}
        </div>
      )}

      {/* Right section */}
      <div className="flex items-center gap-3">
        {/* Notifications */}
        <button
          className="relative rounded-lg p-2 text-secondary-500 hover:bg-secondary-100"
          aria-label="Notifications"
        >
          <Bell className="h-5 w-5" />
          {/* Notification indicator */}
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger" />
        </button>

        {/* User menu */}
        <div className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-secondary-100">
          {/* Avatar */}
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-medium text-white">
            {initials}
          </div>

          {/* User info (hidden on mobile) */}
          <div className="hidden sm:block">
            <p className="text-sm font-medium text-secondary-900">
              {user.full_name || 'User'}
            </p>
            <p className="text-xs text-secondary-500">{user.email}</p>
          </div>

          {/* Dropdown icon placeholder */}
          <User className="hidden h-4 w-4 text-secondary-400 sm:block" />
        </div>
      </div>
    </header>
  );
}
