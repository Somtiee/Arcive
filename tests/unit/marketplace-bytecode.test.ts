import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { keccak256 } from "viem";
import { describe, expect, it } from "vitest";

import {
  MARKETPLACE_CONSTRUCTOR_ABI,
  MARKETPLACE_CREATION_BYTECODE,
  MARKETPLACE_RUNTIME_CODE_HASH,
  MARKETPLACE_SOURCE_SHA256,
} from "@/lib/arc/marketplace-bytecode";

const SOURCE = "contracts-evm/src/ArciveMarketplace.sol";
const ARTIFACT = "contracts-evm/out/ArciveMarketplace.sol/ArciveMarketplace.json";

describe("packaged marketplace bytecode", () => {
  it("was compiled from the contract source in this repository", () => {
    const sha = createHash("sha256").update(readFileSync(SOURCE, "utf8").replace(/\r\n/g, "\n")).digest("hex");
    expect(sha, "ArciveMarketplace.sol changed: run forge build, then node scripts/export-marketplace-bytecode.mjs").toBe(
      MARKETPLACE_SOURCE_SHA256,
    );
  });

  it("takes owner, fee recipient and fee bps", () => {
    expect(MARKETPLACE_CONSTRUCTOR_ABI[0].inputs.map((input) => input.type)).toEqual(["address", "address", "uint16"]);
    expect(MARKETPLACE_CREATION_BYTECODE).toMatch(/^0x[0-9a-f]+$/);
  });

  it.runIf(existsSync(ARTIFACT))("matches the local Foundry build", () => {
    const artifact = JSON.parse(readFileSync(ARTIFACT, "utf8"));
    expect(MARKETPLACE_CREATION_BYTECODE).toBe(artifact.bytecode.object);
    expect(MARKETPLACE_RUNTIME_CODE_HASH).toBe(keccak256(artifact.deployedBytecode.object));
  });
});
