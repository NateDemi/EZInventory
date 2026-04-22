'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar, Header, StoreSwitcher } from '@/components/layout';
import { useStore } from '@/lib/store-context';
import type { Profile } from '@/types/database';

interface DashboardShellProps {
  user: Profile;
  storeName?: string;
  children: React.ReactNode;
}

export function DashboardShell({ user, storeName, children }: DashboardShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { activeStore } = useStore();

  // Use activeStore name if available, fallback to prop
  const displayStoreName = activeStore?.name || storeName;

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar - Mobile */}
      <div
        className={`fixed inset-y-0 left-0 z-50 transform lg:hidden ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } transition-transform duration-300 ease-in-out`}
      >
        <Sidebar
          currentPath={pathname}
          storeName={displayStoreName}
        />
      </div>

      {/* Sidebar - Desktop */}
      <div className="hidden lg:flex">
        <Sidebar
          currentPath={pathname}
          storeName={displayStoreName}
          collapsed={sidebarCollapsed}
          onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        />
      </div>

      {/* Main content area */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          user={user}
          storeName={displayStoreName}
          onMenuToggle={() => setSidebarOpen(true)}
          storeSwitcher={<StoreSwitcher />}
        />

        {/* Page content */}
        <main className="flex-1 overflow-y-auto bg-secondary-50 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
