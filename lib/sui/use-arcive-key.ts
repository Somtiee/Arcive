"use client";

import { useSyncExternalStore } from "react";

import { getArciveKeyServerState, getArciveKeyState, subscribeArciveKey } from "@/lib/sui/arcive-key-wallet";

/** Live ARCIVE key state (address, key number, connected, remembered for this Arc account). */
export function useArciveKey() {
  return useSyncExternalStore(subscribeArciveKey, getArciveKeyState, getArciveKeyServerState);
}
