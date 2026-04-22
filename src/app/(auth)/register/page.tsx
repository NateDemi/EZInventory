'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/ToastProvider';
import { signUp } from '@/lib/supabase/auth';
import { createStore } from '@/lib/supabase/queries';

type OnboardingStep = 1 | 2;

const TIMEZONE_OPTIONS = [
  { value: 'America/New_York', label: 'Eastern Time (America/New_York)' },
  { value: 'America/Chicago', label: 'Central Time (America/Chicago)' },
  { value: 'America/Denver', label: 'Mountain Time (America/Denver)' },
  { value: 'America/Los_Angeles', label: 'Pacific Time (America/Los_Angeles)' },
  { value: 'America/Anchorage', label: 'Alaska Time (America/Anchorage)' },
  { value: 'Pacific/Honolulu', label: 'Hawaii Time (Pacific/Honolulu)' },
  { value: 'UTC', label: 'UTC' },
];

export default function RegisterPage() {
  const router = useRouter();
  const { toast } = useToast();

  // Onboarding step tracking
  const [step, setStep] = useState<OnboardingStep>(1);
  const [userId, setUserId] = useState<string | null>(null);

  // Step 1 - Account fields
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Step 2 - Store fields
  const [storeName, setStoreName] = useState('');
  const [timezone, setTimezone] = useState('America/New_York');

  // State
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{
    fullName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
    storeName?: string;
  }>({});

  const validateStep1 = () => {
    const newErrors: typeof errors = {};

    if (!fullName.trim()) {
      newErrors.fullName = 'Full name is required';
    }

    if (!email) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = 'Please enter a valid email address';
    }

    if (!password) {
      newErrors.password = 'Password is required';
    } else if (password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validateStep2 = () => {
    const newErrors: typeof errors = {};

    if (!storeName.trim()) {
      newErrors.storeName = 'Store name is required';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleStep1Submit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateStep1()) {
      return;
    }

    setLoading(true);

    try {
      const { user } = await signUp(email, password, fullName);

      if (user?.identities?.length === 0) {
        // Email already registered
        toast({
          type: 'error',
          title: 'Email already registered',
          message: 'Please sign in or use a different email address.',
        });
        return;
      }

      if (!user?.id) {
        toast({
          type: 'error',
          title: 'Registration failed',
          message: 'Could not create account. Please try again.',
        });
        return;
      }

      // Store user ID and move to step 2
      setUserId(user.id);
      setStep(2);
      setErrors({});

      toast({
        type: 'success',
        title: 'Account created!',
        message: 'Now let\'s set up your store.',
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to create account';
      toast({
        type: 'error',
        title: 'Registration failed',
        message: errorMessage,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateStep2()) {
      return;
    }

    if (!userId) {
      toast({
        type: 'error',
        title: 'Session error',
        message: 'User session not found. Please try signing up again.',
      });
      setStep(1);
      return;
    }

    setLoading(true);

    try {
      await createStore(userId, storeName.trim(), timezone);

      toast({
        type: 'success',
        title: 'Store created!',
        message: 'Welcome to Inventory Tracker.',
      });

      // Redirect to dashboard
      router.push('/');
      router.refresh();
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Failed to create store';
      toast({
        type: 'error',
        title: 'Store creation failed',
        message: errorMessage,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {/* Progress indicator */}
      <div className="mb-6">
        <div className="flex items-center justify-center space-x-4">
          <div className="flex items-center">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                step >= 1
                  ? 'bg-primary text-white'
                  : 'bg-secondary-200 text-secondary-500'
              }`}
            >
              1
            </div>
            <span className="ml-2 text-sm font-medium text-secondary-700">
              Account
            </span>
          </div>
          <div className="h-px w-8 bg-secondary-300" />
          <div className="flex items-center">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                step >= 2
                  ? 'bg-primary text-white'
                  : 'bg-secondary-200 text-secondary-500'
              }`}
            >
              2
            </div>
            <span className="ml-2 text-sm font-medium text-secondary-700">
              Store
            </span>
          </div>
        </div>
      </div>

      {step === 1 && (
        <>
          <div className="mb-6 text-center">
            <h2 className="text-xl font-semibold text-secondary-900">
              Create an account
            </h2>
            <p className="mt-1 text-sm text-secondary-500">
              Get started with Inventory Tracker
            </p>
          </div>

          <form onSubmit={handleStep1Submit} className="space-y-4">
            <Input
              label="Full Name"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              error={errors.fullName}
              placeholder="John Doe"
              autoComplete="name"
              disabled={loading}
            />

            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={errors.email}
              placeholder="you@example.com"
              autoComplete="email"
              disabled={loading}
            />

            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={errors.password}
              placeholder="••••••••"
              helperText="Must be at least 8 characters"
              autoComplete="new-password"
              disabled={loading}
            />

            <Input
              label="Confirm Password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={errors.confirmPassword}
              placeholder="••••••••"
              autoComplete="new-password"
              disabled={loading}
            />

            <Button type="submit" loading={loading} className="w-full">
              Continue
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-secondary-600">
            Already have an account?{' '}
            <Link
              href="/login"
              className="font-medium text-primary hover:text-primary-700"
            >
              Sign in
            </Link>
          </p>
        </>
      )}

      {step === 2 && (
        <>
          <div className="mb-6 text-center">
            <h2 className="text-xl font-semibold text-secondary-900">
              Set up your store
            </h2>
            <p className="mt-1 text-sm text-secondary-500">
              Tell us about your business
            </p>
          </div>

          <form onSubmit={handleStep2Submit} className="space-y-4">
            <Input
              label="Store Name"
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              error={errors.storeName}
              placeholder="My Awesome Store"
              disabled={loading}
            />

            <Select
              label="Timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              options={TIMEZONE_OPTIONS}
              disabled={loading}
            />

            <Button type="submit" loading={loading} className="w-full">
              Create Store
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-secondary-500">
            You can update these settings later in your store settings.
          </p>
        </>
      )}
    </div>
  );
}
