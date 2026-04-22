'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  Receipt,
  Users,
  Settings,
  LogOut,
  ChevronLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { signOut } from '@/lib/supabase/auth';
import { useToast } from '@/components/ui/ToastProvider';

interface SidebarProps {
  currentPath: string;
  storeName?: string;
  collapsed?: boolean;
  onToggle?: () => void;
}

const navItems = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/inventory', label: 'Inventory', icon: Package },
  { href: '/receipts', label: 'Receipts', icon: Receipt },
  { href: '/vendors', label: 'Vendors', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ currentPath, storeName, collapsed, onToggle }: SidebarProps) {
  const router = useRouter();
  const { toast } = useToast();

  const handleSignOut = async () => {
    try {
      await signOut();
      toast({
        type: 'success',
        title: 'Signed out',
        message: 'You have been signed out successfully.',
      });
      router.push('/login');
      router.refresh();
    } catch (error) {
      toast({
        type: 'error',
        title: 'Sign out failed',
        message: error instanceof Error ? error.message : 'Failed to sign out',
      });
    }
  };

  return (
    <aside
      className={cn(
        'flex h-full flex-col bg-secondary-900 text-white transition-all duration-300',
        collapsed ? 'w-16' : 'w-64'
      )}
    >
      {/* Store Header */}
      <div className="flex h-16 items-center justify-between border-b border-secondary-700 px-4">
        {!collapsed && (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
              <Package className="h-5 w-5" />
            </div>
            <span className="font-semibold truncate">{storeName || 'My Store'}</span>
          </div>
        )}
        {collapsed && (
          <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
            <Package className="h-5 w-5" />
          </div>
        )}
        {onToggle && !collapsed && (
          <button
            onClick={onToggle}
            className="rounded p-1 text-secondary-400 hover:bg-secondary-800 hover:text-white"
            aria-label="Collapse sidebar"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 p-3">
        {navItems.map((item) => {
          const isActive =
            item.href === '/'
              ? currentPath === '/'
              : currentPath.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-primary text-white'
                  : 'text-secondary-300 hover:bg-secondary-800 hover:text-white'
              )}
              title={collapsed ? item.label : undefined}
            >
              <item.icon className="h-5 w-5 flex-shrink-0" />
              {!collapsed && <span>{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Sign Out Button */}
      <div className="border-t border-secondary-700 p-3">
        <button
          onClick={handleSignOut}
          className={cn(
            'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-secondary-300 transition-colors hover:bg-secondary-800 hover:text-white'
          )}
          title={collapsed ? 'Sign out' : undefined}
        >
          <LogOut className="h-5 w-5 flex-shrink-0" />
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </aside>
  );
}
