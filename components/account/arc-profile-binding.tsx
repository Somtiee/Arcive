"use client";

import { useArcProfileBinding } from "@/lib/profile/use-profile";

/** Renders nothing. Keeps the Zustand profile store in sync with the Arc connection. */
export function ArcProfileBinding() {
  useArcProfileBinding();
  return null;
}
