'use client';

import { Check, Film, Sparkles, Ticket, type LucideIcon } from 'lucide-react';

export { Check, Film, Sparkles, Ticket };
export type { LucideIcon };

export function LiveIcon({
  icon: Icon,
  size = 18,
  className = '',
  strokeWidth = 2,
  fill,
}: {
  icon: LucideIcon;
  size?: number;
  className?: string;
  strokeWidth?: number;
  fill?: string;
}) {
  return (
    <Icon
      size={size}
      className={className}
      strokeWidth={strokeWidth}
      fill={fill}
      aria-hidden
    />
  );
}
