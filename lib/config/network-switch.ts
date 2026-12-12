"use client";

import { NETWORK_COOKIE, type NetworkTier } from "@/lib/config/networks";

/**
 * Switches the whole app to another network. The choice is stored in a cookie (read by browser code and server
 * routes alike) and the page reloads, so wallets, storage clients and caches all start again on that network.
 * Testnet and Mainnet state never share a live session.
 */
export function switchNetwork(tier: NetworkTier) {
  document.cookie = `${NETWORK_COOKIE}=${tier}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.location.reload();
}
