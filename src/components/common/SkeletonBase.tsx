import React from 'react';

export type SkeletonAnimation = 'shimmer' | 'pulse' | 'none';
export type SkeletonTheme = 'light' | 'dark';

export interface SkeletonProps {
  /** Width of the skeleton block (e.g. '100%', '12rem', 160). */
  width?: string | number;
  /** Height of the skeleton block (e.g. '1rem', '240px', 40). */
  height?: string | number;
  /** CSS border-radius value (e.g. '0.75rem', '9999px', 12). */
  borderRadius?: string | number;
  /** Animation style: 'shimmer' (default), 'pulse', or 'none'. */
  animation?: SkeletonAnimation;
  /** Optional explicit theme override; defaults to active light/dark theme tokens. */
  theme?: SkeletonTheme;
  /** Additional Tailwind / CSS classes. */
  className?: string;
  /** Optional inline styles merged with dimension props. */
  style?: React.CSSProperties;
}

function toCssDimension(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
}

/**
 * Base accessible skeleton placeholder supporting width, height, border radius,
 * shimmer/pulse animation variants, and light/dark theme tokens.
 */
export function Skeleton({
  width,
  height,
  borderRadius,
  animation = 'shimmer',
  theme,
  className = '',
  style,
}: SkeletonProps) {
  const animationClass =
    animation === 'shimmer'
      ? 'wra-skeleton-shimmer'
      : animation === 'pulse'
        ? 'wra-skeleton-pulse'
        : '';

  const themeClass =
    theme === 'light'
      ? 'wra-skeleton-light'
      : theme === 'dark'
        ? 'wra-skeleton-dark'
        : '';

  const mergedStyle: React.CSSProperties = {
    ...(width !== undefined ? { width: toCssDimension(width) } : {}),
    ...(height !== undefined ? { height: toCssDimension(height) } : {}),
    ...(borderRadius !== undefined ? { borderRadius: toCssDimension(borderRadius) } : {}),
    ...style,
  };

  return (
    <div
      aria-hidden="true"
      className={`wra-skeleton pointer-events-none select-none rounded-xl ${animationClass} ${themeClass} ${className}`.trim()}
      style={mergedStyle}
    />
  );
}

export interface SkeletonRegionProps {
  label: string;
  children: React.ReactNode;
  className?: string;
  /** Set true to skip the 110ms fast-response anti-flicker fade-in delay. */
  immediate?: boolean;
}

/**
 * Accessible loading container wrapping skeleton placeholders.
 * Announces loading state once to screen readers while hiding decorative skeleton shapes.
 */
export function SkeletonRegion({
  label,
  children,
  className = '',
  immediate = false,
}: SkeletonRegionProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
      className={`${immediate ? '' : 'wra-skeleton-container'} ${className}`.trim()}
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
