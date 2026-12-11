import { readFileSync } from "node:fs";

import { DefaultSealAdapter } from "@arcadiasystems/morse-sdk";
import { SessionKey } from "@mysten/seal";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";

import { resolveNetworkConfig } from "@/lib/config/networks";
import { MorseStorageAdapter } from "@/lib/storage/morse-adapter";
import { buildStorageProfile } from "@/lib/storage/profile";
import { BytesSigningWalletAdapter } from "@/lib/storage/wallet-adapter";

/**
 * Testnet-only integration helpers. Throwaway keypairs are read from the JSON file named by
 * ARCIVE_TESTNET_WALLETS (never committed). These tests refuse to run against Mainnet.
 */
export const walletsPath = process.env.ARCIVE_TESTNET_WALLETS;

export type TestWallets = Record<"owner" | "recipient" | "outsider", Ed25519Keypair>;

export function loadTestWallets(): TestWallets {
  const raw = JSON.parse(readFileSync(walletsPath!, "utf8")) as Record<string, { secret: string }>;
  return {
    owner: Ed25519Keypair.fromSecretKey(raw.owner.secret),
    recipient: Ed25519Keypair.fromSecretKey(raw.recipient.secret),
    outsider: Ed25519Keypair.fromSecretKey(raw.outsider.secret),
  };
}

export function testnetProfile() {
  process.env.NEXT_PUBLIC_ARCIVE_NETWORK = "testnet";
  const profile = buildStorageProfile(resolveNetworkConfig());
  if (profile.tier !== "testnet") throw new Error("Integration tests run on Testnet only.");
  return profile;
}

export function createTestAdapter(keypair: Ed25519Keypair) {
  const profile = testnetProfile();
  const suiClient = new SuiGrpcClient({ network: "testnet", baseUrl: profile.morse.rpcUrl ?? "https://fullnode.testnet.sui.io:443" });
  const seal = DefaultSealAdapter.fromMorseConfig(profile.morse, {}, suiClient);
  const adapter = new MorseStorageAdapter({
    profile,
    suiClient,
    seal,
    getWalrusSigner: async () => keypair,
    createWallet: ({ onSubmitted }) =>
      new BytesSigningWalletAdapter({
        address: keypair.toSuiAddress(),
        client: suiClient,
        signBytes: (bytes) => keypair.signTransaction(bytes),
        onSubmitted,
      }),
    fetchBlob: async (blobId, signal) => {
      const response = await fetch(`${profile.aggregatorUrl}/v1/blobs/${encodeURIComponent(blobId)}`, { signal });
      if (!response.ok) throw new Error(`Aggregator returned ${response.status}`);
      return new Uint8Array(await response.arrayBuffer());
    },
  });
  return { adapter, suiClient, profile };
}

export async function sessionKeyFor(keypair: Ed25519Keypair, suiClient: SuiGrpcClient, packageId: string) {
  return SessionKey.create({ address: keypair.toSuiAddress(), packageId, ttlMin: 10, signer: keypair, suiClient });
}
