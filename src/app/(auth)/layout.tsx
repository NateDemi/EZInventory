import { Package } from 'lucide-react';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-primary-50 to-primary-100 px-4 py-12">
      {/* Branding Header */}
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-white">
          <Package className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-bold text-secondary-900">Inventory Tracker</h1>
      </div>

      {/* Auth Card */}
      <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
        {children}
      </div>

      {/* Footer */}
      <p className="mt-8 text-sm text-secondary-500">
        &copy; {new Date().getFullYear()} Inventory Tracker. All rights reserved.
      </p>
    </div>
  );
}
