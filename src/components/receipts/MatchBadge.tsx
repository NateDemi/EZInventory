'use client';

import { cn } from '@/lib/utils';
import type { MatchStatus } from '@/types/database';

interface MatchBadgeProps {
  status: MatchStatus;
  confidence?: number;
}

export function MatchBadge({ status, confidence }: MatchBadgeProps) {
  const getStatusConfig = () => {
    switch (status) {
      case 'confirmed':
        return {
          label: 'Confirmed ✓',
          className: 'bg-success-100 text-success-700',
        };
      case 'auto_matched':
        // Match found but needs review (confidence < 0.85)
        return {
          label: `Match Found (${confidence !== undefined ? Math.round(confidence * 100) : '?'}%)`,
          className: 'bg-warning-100 text-warning-700',
        };
      case 'unmatched':
        return {
          label: 'Unmatched',
          className: 'bg-danger-100 text-danger-700',
        };
      case 'skipped':
        return {
          label: 'Skipped',
          className: 'bg-secondary-100 text-secondary-700',
        };
      default:
        return {
          label: status,
          className: 'bg-secondary-100 text-secondary-700',
        };
    }
  };

  const config = getStatusConfig();

  return (
    <span
      className={cn(
        'inline-flex items-center px-2.5 py-1 text-sm font-medium rounded-full',
        config.className
      )}
    >
      {config.label}
    </span>
  );
}
