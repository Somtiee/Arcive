export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0) return "Unknown size";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function formatDateTime(ms: number | null | undefined) {
  if (!ms) return "Unknown";
  return new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(ms: number | null | undefined) {
  if (!ms) return "Unknown";
  return new Date(ms).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function shortId(id: string | null | undefined, head = 6, tail = 4) {
  if (!id) return "None";
  return id.length <= head + tail + 1 ? id : `${id.slice(0, head)}…${id.slice(-tail)}`;
}

/** Days until `ms`, rounded down; negative when past. */
export function daysUntil(ms: number | null | undefined) {
  if (!ms) return null;
  return Math.floor((ms - Date.now()) / 86_400_000);
}
