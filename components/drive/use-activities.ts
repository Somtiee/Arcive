"use client";

import { useSyncExternalStore } from "react";

import { ACTIVITY_EVENT, getActivities, type DriveActivity } from "@/lib/drive/activity";

const EMPTY: DriveActivity[] = [];
let cachedKey = "";
let cached: DriveActivity[] = EMPTY;

// useSyncExternalStore needs a stable reference while the data is unchanged, otherwise React
// re-renders forever. getActivities() builds a new array on every call, so cache by content.
function getSnapshot(): DriveActivity[] {
  const items = getActivities();
  const key = JSON.stringify(items);
  if (key !== cachedKey) {
    cachedKey = key;
    cached = items.length === 0 ? EMPTY : items;
  }
  return cached;
}

function getServerSnapshot(): DriveActivity[] {
  return EMPTY;
}

function subscribe(callback: () => void) {
  window.addEventListener(ACTIVITY_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(ACTIVITY_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

export function useActivities(): DriveActivity[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
