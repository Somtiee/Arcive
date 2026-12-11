import type { NetworkTier } from "@/lib/config/networks";
import type { LinkedSuiIdentity } from "@/lib/profile/types";

import { arcTierForChainId } from "./profile";

/**
 * Whether the connected wallets may perform storage operations on this deployment's network. Every
 * check must pass before an upload or share starts; this is what stops mixed-network transactions
 * (an Arc Testnet account writing to Sui Mainnet, a Sui wallet on the wrong chain, and so on).
 */

export type ReadinessInput = {
  tier: NetworkTier;
  walletChain: string;
  arcAddress: string | null;
  arcChainId: number | undefined;
  linkedSui: LinkedSuiIdentity | null;
  suiAddress: string | null;
  /** Chains the connected Sui account declares, e.g. ["sui:testnet"]. Empty if unknown. */
  suiAccountChains: readonly string[];
};

export type ReadinessIssue =
  | "arc-disconnected"
  | "arc-wrong-network"
  | "sui-disconnected"
  | "sui-not-linked"
  | "sui-link-unverified"
  | "sui-link-wrong-network"
  | "sui-account-mismatch"
  | "sui-wrong-network";

export type Readiness = { ready: boolean; issues: { code: ReadinessIssue; message: string }[] };

const net = (tier: NetworkTier) => (tier === "mainnet" ? "Mainnet" : "Testnet");

export function checkReadiness(input: ReadinessInput): Readiness {
  const issues: Readiness["issues"] = [];
  const add = (code: ReadinessIssue, message: string) => issues.push({ code, message });

  if (!input.arcAddress) {
    add("arc-disconnected", "Connect your Arc wallet.");
  } else {
    const arcTier = arcTierForChainId(input.arcChainId);
    if (arcTier !== input.tier) {
      add("arc-wrong-network", `Your Arc wallet is not on Arc ${net(input.tier)}. Switch it in your wallet.`);
    }
  }

  if (!input.linkedSui) {
    add("sui-not-linked", "Link a Sui wallet to your ARCIVE profile.");
  } else if (!input.linkedSui.verified) {
    add("sui-link-unverified", "Verify your linked Sui wallet by signing the link message.");
  } else if (input.linkedSui.tier !== input.tier) {
    add("sui-link-wrong-network", `Your Sui link was verified on ${net(input.linkedSui.tier)}. Re-link it on ${net(input.tier)}.`);
  }

  if (!input.suiAddress) {
    add("sui-disconnected", "Connect your linked Sui wallet.");
  } else {
    if (input.linkedSui && input.linkedSui.address.toLowerCase() !== input.suiAddress.toLowerCase()) {
      add("sui-account-mismatch", "The connected Sui account is not the one linked to this profile.");
    }
    if (input.suiAccountChains.length > 0 && !input.suiAccountChains.includes(input.walletChain)) {
      add("sui-wrong-network", `Your Sui wallet is not on Sui ${net(input.tier)}. Switch networks in your wallet.`);
    }
  }

  return { ready: issues.length === 0, issues };
}
