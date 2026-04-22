'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useStore } from '@/lib/store-context';
import { createNewStore } from '@/app/(dashboard)/actions';
import { Card, Badge, Button, Input, Select, Modal, useToast } from '@/components/ui';
import type { Profile, PosConfig } from '@/types/database';

interface SettingsClientProps {
  profile: Profile | null;
  userEmail: string;
}

const timezones = [
  { value: 'America/New_York', label: 'Eastern Time (ET)' },
  { value: 'America/Chicago', label: 'Central Time (CT)' },
  { value: 'America/Denver', label: 'Mountain Time (MT)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (PT)' },
  { value: 'America/Anchorage', label: 'Alaska Time (AKT)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time (HT)' },
];

const environmentOptions = [
  { value: 'sandbox', label: 'Sandbox (Testing)' },
  { value: 'production', label: 'Production (Live)' },
];

/** Mask an API key to show only last 4 characters */
function maskApiKey(apiKey: string): string {
  if (apiKey.length <= 4) return '****';
  return `sk-...${apiKey.slice(-4)}`;
}

export function SettingsClient({ profile, userEmail }: SettingsClientProps) {
  const router = useRouter();
  const { activeStore, stores } = useStore();
  const { toast } = useToast();

  // Create store modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreTimezone, setNewStoreTimezone] = useState('America/New_York');

  // POS config modal state
  const [isPosModalOpen, setIsPosModalOpen] = useState(false);
  const [isPosSubmitting, setIsPosSubmitting] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);
  const [posMerchantId, setPosMerchantId] = useState('');
  const [posApiKey, setPosApiKey] = useState('');
  const [posEnvironment, setPosEnvironment] = useState<'sandbox' | 'production'>('sandbox');

  // Disconnect confirmation modal state
  const [isDisconnectModalOpen, setIsDisconnectModalOpen] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  // Check POS connection status
  const posConfig = activeStore?.pos_config as PosConfig | null;
  const posConnected = Boolean(posConfig?.provider && posConfig?.api_key);
  const posProvider = posConfig?.provider;

  // Get OCR provider from env (would typically come from store config)
  const ocrProvider = 'veryfi';

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!newStoreName.trim()) {
      setCreateError('Store name is required');
      return;
    }

    setIsCreating(true);

    try {
      const formData = new FormData();
      formData.append('name', newStoreName.trim());
      if (newStoreTimezone) {
        formData.append('timezone', newStoreTimezone);
      }

      const result = await createNewStore(formData);

      if (result.success) {
        setIsCreateModalOpen(false);
        setNewStoreName('');
        setNewStoreTimezone('America/New_York');
        toast({ type: 'success', title: 'Store created successfully' });
        router.refresh();
      } else {
        setCreateError(result.error || 'Failed to create store');
      }
    } catch (error) {
      console.error('Error creating store:', error);
      setCreateError('An unexpected error occurred');
    } finally {
      setIsCreating(false);
    }
  };

  const openPosModal = () => {
    // Pre-fill with existing values if connected
    if (posConnected && posConfig) {
      setPosMerchantId(posConfig.merchant_id || '');
      setPosApiKey(''); // Don't pre-fill the API key for security
      setPosEnvironment(posConfig.environment || 'sandbox');
    } else {
      setPosMerchantId('');
      setPosApiKey('');
      setPosEnvironment('sandbox');
    }
    setPosError(null);
    setIsPosModalOpen(true);
  };

  const closePosModal = () => {
    setIsPosModalOpen(false);
    setPosError(null);
    setPosMerchantId('');
    setPosApiKey('');
    setPosEnvironment('sandbox');
  };

  const handlePosSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPosError(null);

    if (!posMerchantId.trim()) {
      setPosError('Merchant ID is required');
      return;
    }

    if (!posApiKey.trim()) {
      setPosError('API Key is required');
      return;
    }

    if (!activeStore) {
      setPosError('No store selected');
      return;
    }

    setIsPosSubmitting(true);

    try {
      const response = await fetch('/api/stores/pos-config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          store_id: activeStore.id,
          provider: 'clover',
          merchant_id: posMerchantId.trim(),
          api_key: posApiKey.trim(),
          environment: posEnvironment,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to save POS configuration');
      }

      closePosModal();
      toast({ type: 'success', title: 'POS connected successfully' });
      router.refresh();
    } catch (error) {
      console.error('Error saving POS config:', error);
      setPosError(error instanceof Error ? error.message : 'An unexpected error occurred');
    } finally {
      setIsPosSubmitting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!activeStore) return;

    setIsDisconnecting(true);

    try {
      const response = await fetch('/api/stores/pos-config', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          store_id: activeStore.id,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to disconnect POS');
      }

      setIsDisconnectModalOpen(false);
      toast({ type: 'success', title: 'POS disconnected successfully' });
      router.refresh();
    } catch (error) {
      console.error('Error disconnecting POS:', error);
      toast({
        type: 'error',
        title: error instanceof Error ? error.message : 'Failed to disconnect POS',
      });
    } finally {
      setIsDisconnecting(false);
    }
  };

  if (!activeStore) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-secondary-500">No store selected. Please select or create a store.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-secondary-900">Settings</h1>
          <p className="text-secondary-500">Manage your store and account settings</p>
        </div>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          Create New Store
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Store Settings */}
        <Card title="Store Settings">
          <form className="space-y-4">
            <div>
              <Input
                label="Store Name"
                value={activeStore.name}
                disabled
              />
              <p className="text-xs text-secondary-500 mt-1">Contact support to change your store name</p>
            </div>

            <div>
              <Select
                label="Timezone"
                value={activeStore.timezone}
                options={timezones}
                disabled
              />
              <p className="text-xs text-secondary-500 mt-1">Used for reporting and receipt dates</p>
            </div>

            <div className="pt-2">
              <Button variant="secondary" disabled>
                Save Changes
              </Button>
            </div>
          </form>
        </Card>

        {/* Account Settings */}
        <Card title="Account Settings">
          <div className="space-y-4">
            <div>
              <Input
                label="Email"
                type="email"
                value={userEmail}
                disabled
              />
            </div>

            <div>
              <Input
                label="Full Name"
                value={profile?.full_name || ''}
                disabled
              />
            </div>

            <div className="pt-2">
              <Button variant="secondary" disabled>
                Update Profile
              </Button>
            </div>
          </div>
        </Card>
      </div>

      {/* Store Summary */}
      <Card title="Your Stores">
        <div className="space-y-3">
          {stores.map((store) => (
            <div
              key={store.id}
              className={`flex items-center justify-between p-3 border rounded-lg ${
                store.id === activeStore.id ? 'border-primary-500 bg-primary-50' : ''
              }`}
            >
              <div>
                <p className="font-medium text-secondary-900">{store.name}</p>
                <p className="text-sm text-secondary-500">{store.timezone}</p>
              </div>
              {store.id === activeStore.id && (
                <Badge variant="success" size="sm">Active</Badge>
              )}
            </div>
          ))}
          <p className="text-sm text-secondary-500 pt-2">
            Use the store switcher in the sidebar to change your active store.
          </p>
        </div>
      </Card>

      {/* Integrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* POS Integration */}
        <Card title="POS Integration">
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-secondary-100 rounded-lg flex items-center justify-center">
                  <svg className="h-6 w-6 text-secondary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-secondary-900">Clover POS</p>
                  <div className="flex items-center gap-2 mt-1">
                    {posConnected && posProvider === 'clover' ? (
                      <>
                        <Badge variant="success" size="sm">Connected</Badge>
                        <span className="text-xs text-secondary-500">
                          {posConfig?.environment === 'production' ? 'Production' : 'Sandbox'}
                        </span>
                      </>
                    ) : (
                      <Badge variant="default" size="sm">Not Connected</Badge>
                    )}
                  </div>
                  {posConnected && posConfig && (
                    <div className="mt-2 text-xs text-secondary-500 space-y-1">
                      <p>Merchant ID: {posConfig.merchant_id}</p>
                      <p>API Key: {maskApiKey(posConfig.api_key)}</p>
                      {posConfig.connected_at && (
                        <p>Connected: {new Date(posConfig.connected_at).toLocaleDateString()}</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <Button variant="secondary" onClick={openPosModal}>
                  {posConnected && posProvider === 'clover' ? 'Update' : 'Connect'}
                </Button>
                {posConnected && posProvider === 'clover' && (
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => setIsDisconnectModalOpen(true)}
                  >
                    Disconnect
                  </Button>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between p-4 border rounded-lg opacity-60">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-secondary-100 rounded-lg flex items-center justify-center">
                  <svg className="h-6 w-6 text-secondary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-secondary-900">Square POS</p>
                  <p className="text-sm text-secondary-500">Coming in Phase 2</p>
                </div>
              </div>
              <Badge variant="default" size="sm">Coming Soon</Badge>
            </div>

            <p className="text-sm text-secondary-500">
              Connect your POS system to automatically sync inventory changes from sales.
            </p>
          </div>
        </Card>

        {/* OCR Settings */}
        <Card title="OCR Provider">
          <div className="space-y-4">
            <div className="flex items-center justify-between p-4 border rounded-lg">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-primary-100 rounded-lg flex items-center justify-center">
                  <svg className="h-6 w-6 text-primary-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div>
                  <p className="font-medium text-secondary-900">
                    {ocrProvider === 'veryfi' ? 'Veryfi' : 'Nanonets'}
                  </p>
                  <Badge variant="success" size="sm">Active</Badge>
                </div>
              </div>
            </div>

            <p className="text-sm text-secondary-500">
              Receipt scanning is powered by {ocrProvider === 'veryfi' ? 'Veryfi' : 'Nanonets'} OCR.
              Contact support to change providers.
            </p>
          </div>
        </Card>
      </div>

      {/* Danger Zone */}
      <Card title="Danger Zone" className="border-danger-200">
        <div className="space-y-4">
          <div className="flex items-center justify-between p-4 border border-danger-200 rounded-lg bg-danger-50">
            <div>
              <p className="font-medium text-danger-900">Delete Store</p>
              <p className="text-sm text-danger-700">
                Permanently delete your store and all associated data. This action cannot be undone.
              </p>
            </div>
            <Button variant="danger" disabled>
              Delete Store
            </Button>
          </div>
        </div>
      </Card>

      {/* Create Store Modal */}
      <Modal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setCreateError(null);
          setNewStoreName('');
        }}
        title="Create New Store"
        size="sm"
      >
        <form onSubmit={handleCreateStore} className="p-6 space-y-4">
          {createError && (
            <div className="p-3 bg-danger-50 border border-danger-200 rounded-lg">
              <p className="text-sm text-danger-700">{createError}</p>
            </div>
          )}

          <Input
            label="Store Name"
            placeholder="Enter store name"
            value={newStoreName}
            onChange={(e) => setNewStoreName(e.target.value)}
            required
          />

          <Select
            label="Timezone"
            value={newStoreTimezone}
            onChange={(e) => setNewStoreTimezone(e.target.value)}
            options={timezones}
          />

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setIsCreateModalOpen(false);
                setCreateError(null);
                setNewStoreName('');
              }}
              disabled={isCreating}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isCreating}>
              {isCreating ? 'Creating...' : 'Create Store'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* POS Configuration Modal */}
      <Modal
        isOpen={isPosModalOpen}
        onClose={closePosModal}
        title={posConnected ? 'Update Clover POS Configuration' : 'Connect Clover POS'}
        size="md"
      >
        <form onSubmit={handlePosSubmit} className="p-6 space-y-4">
          {posError && (
            <div className="p-3 bg-danger-50 border border-danger-200 rounded-lg">
              <p className="text-sm text-danger-700">{posError}</p>
            </div>
          )}

          <div className="bg-secondary-50 border border-secondary-200 rounded-lg p-4">
            <p className="text-sm text-secondary-700">
              Enter your Clover API credentials to enable automatic inventory sync from POS sales.
              You can find these in your Clover Developer Dashboard.
            </p>
          </div>

          <Input
            label="Merchant ID"
            placeholder="Enter your Clover Merchant ID"
            value={posMerchantId}
            onChange={(e) => setPosMerchantId(e.target.value)}
            required
          />

          <Input
            label="API Key (Access Token)"
            type="password"
            placeholder={posConnected ? 'Enter new API key to update' : 'Enter your Clover API Access Token'}
            value={posApiKey}
            onChange={(e) => setPosApiKey(e.target.value)}
            required
          />
          {posConnected && (
            <p className="text-xs text-secondary-500 -mt-2">
              Current key: {maskApiKey(posConfig?.api_key || '')}
            </p>
          )}

          <Select
            label="Environment"
            value={posEnvironment}
            onChange={(e) => setPosEnvironment(e.target.value as 'sandbox' | 'production')}
            options={environmentOptions}
          />
          <p className="text-xs text-secondary-500 -mt-2">
            Use Sandbox for testing. Switch to Production when ready to go live.
          </p>

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={closePosModal}
              disabled={isPosSubmitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPosSubmitting}>
              {isPosSubmitting ? 'Saving...' : posConnected ? 'Update Configuration' : 'Connect POS'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Disconnect Confirmation Modal */}
      <Modal
        isOpen={isDisconnectModalOpen}
        onClose={() => setIsDisconnectModalOpen(false)}
        title="Disconnect Clover POS"
        size="sm"
      >
        <div className="p-6 space-y-4">
          <div className="bg-danger-50 border border-danger-200 rounded-lg p-4">
            <p className="text-sm text-danger-700">
              Are you sure you want to disconnect your Clover POS integration?
              This will stop automatic inventory sync from sales.
            </p>
          </div>

          <p className="text-sm text-secondary-600">
            You can reconnect at any time by entering your credentials again.
          </p>

          <div className="flex gap-3 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIsDisconnectModalOpen(false)}
              disabled={isDisconnecting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={handleDisconnect}
              disabled={isDisconnecting}
            >
              {isDisconnecting ? 'Disconnecting...' : 'Disconnect POS'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
