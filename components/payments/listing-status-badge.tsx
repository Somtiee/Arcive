import { Badge } from "@/components/ui/badge";

/** Status pill for a marketplace listing. */
export function ListingStatusBadge({ active }: { active: boolean }) {
  return active ? (
    <Badge variant="default" className="bg-emerald-600/15 text-emerald-500">
      Active
    </Badge>
  ) : (
    <Badge variant="secondary" className="text-muted-foreground">
      Deactivated
    </Badge>
  );
}

export type SettlementStatus =
  | "awaiting-signature"
  | "payment-pending"
  | "payment-confirmed"
  | "access-pending"
  | "access-granted"
  | "failed";

const LABELS: Record<SettlementStatus, { label: string; cls: string }> = {
  "awaiting-signature": { label: "Awaiting wallet", cls: "bg-amber-500/15 text-amber-500" },
  "payment-pending": { label: "Payment pending", cls: "bg-amber-500/15 text-amber-500" },
  "payment-confirmed": { label: "Payment confirmed", cls: "bg-emerald-600/15 text-emerald-500" },
  "access-pending": { label: "Access pending (Sui)", cls: "bg-blue-500/15 text-blue-500" },
  "access-granted": { label: "Access granted", cls: "bg-emerald-600/15 text-emerald-500" },
  failed: { label: "Failed", cls: "bg-red-600/15 text-red-500" },
};

/**
 * Settlement status pill. See docs/ARC-PAYMENTS.md: Arc payment and Sui access delivery are
 * independent. This badge is the primary UI signal for that trust boundary.
 */
export function SettlementStatusBadge({ status }: { status: SettlementStatus }) {
  const { label, cls } = LABELS[status];
  return (
    <Badge variant="secondary" className={cls}>
      {label}
    </Badge>
  );
}
