/**
 * Deterministic wallet identicon. Produces a stable SVG from a wallet address — no network calls,
 * no third-party service. The hash used is a plain FNV-1a over the normalized address, which is
 * fine for picking colours but is not cryptographic. The output is a square SVG the UI can render
 * directly or embed as a data URI for the avatar <img>.
 */

const PALETTE = [
  "#6366f1", // indigo-500
  "#8b5cf6", // violet-500
  "#a855f7", // purple-500
  "#d946ef", // fuchsia-500
  "#ec4899", // pink-500
  "#f43f5e", // rose-500
  "#f97316", // orange-500
  "#eab308", // yellow-500
  "#22c55e", // green-500
  "#14b8a6", // teal-500
  "#06b6d4", // cyan-500
  "#3b82f6", // blue-500
];

function fnv1a(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function pickColor(hash: number, offset: number): string {
  return PALETTE[(hash + offset) % PALETTE.length]!;
}

/** Deterministic 5x5 symmetric identicon as inline SVG markup. */
export function identiconSvg(address: string, size = 64): string {
  const key = (address || "0x0").toLowerCase();
  const hash = fnv1a(key);
  const fg = pickColor(hash, 0);
  const bg = pickColor(hash, 7);

  const grid: boolean[][] = Array.from({ length: 5 }, () => Array(5).fill(false));
  // Fill left 3 columns from bits of successive rotations of the hash, then mirror.
  let h = hash;
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 3; c++) {
      grid[r]![c] = (h & 1) === 1;
      h = Math.imul(h ^ (h >>> 3), 0x45d9f3b) >>> 0;
    }
    grid[r]![3] = grid[r]![1]!;
    grid[r]![4] = grid[r]![0]!;
  }

  const cell = size / 5;
  let rects = "";
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (grid[r]![c]) {
        rects += `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="${fg}"/>`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Wallet identicon"><rect width="${size}" height="${size}" fill="${bg}"/>${rects}</svg>`;
}

/** Same identicon as a `data:image/svg+xml` URI. */
export function identiconDataUri(address: string, size = 64): string {
  const svg = identiconSvg(address, size);
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
