"use client";

import { Globe, Lock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { daysUntil } from "@/lib/storage/format";
import type { ArciveFileRecord } from "@/lib/storage/types";

export function availabilityBadge(record: ArciveFileRecord) {
  const days = daysUntil(record.storageExpiresAtMs);
  if (record.availability === "expired" || (days !== null && days < 0)) return <Badge variant="destructive">Storage expired</Badge>;
  if (record.availability === "missing") return <Badge variant="destructive">Missing on Walrus</Badge>;
  if (days !== null && days <= 7) return <Badge variant="warning">Expires in {days}d</Badge>;
  if (record.availability === "unverified") return <Badge variant="warning">Not verified yet</Badge>;
  return null;
}

export function EncryptionBadge({ record }: { record: Pick<ArciveFileRecord, "encryption"> }) {
  return record.encryption === "seal" ? (
    <Badge variant="success" className="gap-1">
      <Lock className="h-3 w-3" /> Private
    </Badge>
  ) : (
    <Badge variant="warning" className="gap-1">
      <Globe className="h-3 w-3" /> Public
    </Badge>
  );
}

