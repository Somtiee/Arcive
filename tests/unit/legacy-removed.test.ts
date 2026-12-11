import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Regression guard: the DecenDrive key scheme (SECURITY-FINDINGS.md) must not come back. Its modules
 * are deleted and no source may derive, wrap, store or return the old keys.
 */
const ROOT = join(__dirname, "..", "..");
const SOURCE_DIRS = ["app", "components", "lib"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

describe("legacy key scheme removal", () => {
  it("deleted the insecure encryption and key-wrapping modules", () => {
    for (const file of ["lib/sui/encryption.ts", "lib/sui/share-crypto.ts", "lib/drive/drive-sync.ts", "components/drive/ShareModal.tsx"]) {
      expect(existsSync(join(ROOT, file)), file).toBe(false);
    }
  });

  it("has no code deriving, wrapping or returning the old keys", () => {
    const banned = [/SealFallback/, /deriveShareAccessKey/, /keyWrapper/, /wrapOwnerKeyForRecipient/, /encryptionKeyHash\s*:/, /decryptBytesForOwner/];
    const offenders: string[] = [];
    for (const dir of SOURCE_DIRS) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        const text = readFileSync(file, "utf8");
        if (banned.some((pattern) => pattern.test(text))) offenders.push(file.slice(ROOT.length + 1));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("keeps commercial Seal credentials out of browser-visible configuration", () => {
    const offenders: string[] = [];
    for (const dir of SOURCE_DIRS) {
      for (const file of sourceFiles(join(ROOT, dir))) {
        if (/NEXT_PUBLIC_[A-Z_]*(API_KEY|SECRET|SEAL)/.test(readFileSync(file, "utf8"))) offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
