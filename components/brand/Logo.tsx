import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * ARCIVE logomark. Two concentric arcs over a vault slot, linked by a key-notch:
 * - the outer arc is the "network" (the chain the file lives on),
 * - the inner arc is the "archive" (your storage),
 * - the notch is the owner key that binds the two.
 * The SVG uses `currentColor`, so it inherits text colour. The accent is drawn with an inline gradient
 * when the caller sets `accented`, otherwise everything is monochrome.
 */
export function ArciveLogomark({
  className,
  accented = true,
  size = 28,
  title,
  ...props
}: React.SVGProps<SVGSVGElement> & { size?: number; accented?: boolean; title?: string }) {
  const id = React.useId();
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      role={title ? "img" : "presentation"}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {accented ? (
        <defs>
          <linearGradient id={`${id}-g`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="hsl(243 85% 66%)" />
            <stop offset="100%" stopColor="hsl(272 85% 62%)" />
          </linearGradient>
        </defs>
      ) : null}

      {/* Outer ring: broken at the top, signals "verifiable on-chain". */}
      <path
        d="M16 3.5c6.9 0 12.5 5.6 12.5 12.5S22.9 28.5 16 28.5 3.5 22.9 3.5 16"
        fill="none"
        stroke={accented ? `url(#${id}-g)` : "currentColor"}
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Inner arc: "archive". */}
      <path
        d="M9 16a7 7 0 0 1 14 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        opacity="0.75"
      />
      {/* Vault slot + key notch. */}
      <rect x="13" y="17" width="6" height="7" rx="1.4" fill="currentColor" opacity="0.9" />
      <rect x="15.25" y="19.5" width="1.5" height="3" rx="0.4" fill={accented ? `url(#${id}-g)` : "currentColor"} />
      <circle cx="16" cy="16" r="1.4" fill={accented ? `url(#${id}-g)` : "currentColor"} />
    </svg>
  );
}

/** ARCIVE mark + wordmark, laid out horizontally. Use in headers. */
export function ArciveWordmark({
  className,
  size = 24,
  tagline,
}: {
  className?: string;
  size?: number;
  tagline?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <ArciveLogomark size={size} title="ARCIVE" />
      <span className="flex min-w-0 flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-[0.18em] text-foreground">ARCIVE</span>
        {tagline ? (
          <span className="mt-0.5 hidden truncate text-[10px] text-muted-foreground sm:block">{tagline}</span>
        ) : null}
      </span>
    </span>
  );
}
