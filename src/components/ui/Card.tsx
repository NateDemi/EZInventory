import { cn } from '@/lib/utils';

interface CardProps {
  title?: string;
  description?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Card({ title, description, footer, children, className }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-lg border border-secondary-200 bg-white shadow-sm',
        className
      )}
    >
      {(title || description) && (
        <div className="border-b border-secondary-200 px-6 py-4">
          {title && (
            <h3 className="text-lg font-semibold text-secondary-900">{title}</h3>
          )}
          {description && (
            <p className="mt-1 text-sm text-secondary-500">{description}</p>
          )}
        </div>
      )}
      <div className="px-6 py-4">{children}</div>
      {footer && (
        <div className="border-t border-secondary-200 bg-secondary-50 px-6 py-4">
          {footer}
        </div>
      )}
    </div>
  );
}
