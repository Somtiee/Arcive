"use client";

import * as React from "react";

import { Input } from "@/components/ui/input";
import { parseUsdcAmount } from "@/lib/arc/payments";
import { cn } from "@/lib/utils";

/**
 * Controlled USDC price input. Emits onChange with the parsed native-USDC wei (18 decimals)
 * whenever the input is valid; emits null when empty or invalid, with the current validation error.
 *
 * Decimal note (see docs/ARC-PAYMENTS.md): ARCIVE prices are denominated in Arc's 18-decimal native
 * USDC, which is what msg.value carries. We never parse against the 6-decimal ERC-20 view.
 */
export type UsdcPriceInputProps = {
  value: string;
  onValueChange: (text: string, parsed: bigint | null, error: string | null) => void;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
};

export function UsdcPriceInput({
  value,
  onValueChange,
  disabled,
  placeholder = "0.00",
  className,
  id,
}: UsdcPriceInputProps) {
  const handle = React.useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const next = e.target.value;
      if (!next.trim()) {
        onValueChange(next, null, null);
        return;
      }
      try {
        const wei = parseUsdcAmount(next);
        onValueChange(next, wei, null);
      } catch (err) {
        onValueChange(next, null, err instanceof Error ? err.message : "Invalid price");
      }
    },
    [onValueChange],
  );

  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        $
      </span>
      <Input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={handle}
        disabled={disabled}
        placeholder={placeholder}
        className="pl-6"
        aria-label="Access price in USDC"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
        USDC
      </span>
    </div>
  );
}
