"use client";

import { CheckCircle2, Copy, ExternalLink, Loader2, Rocket, ShieldCheck, Wallet, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { encodeDeployData, formatUnits, getAddress, keccak256, type Address, type Hash } from "viem";
import { useAccount, useBalance, useChainId, useDeployContract, usePublicClient, useSwitchChain } from "wagmi";

import { NetworkSwitch } from "@/components/network/network-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArcConnectDialog } from "@/components/wallet/arc-connect-dialog";
import {
  MARKETPLACE_CONSTRUCTOR_ABI,
  MARKETPLACE_CREATION_BYTECODE,
  MARKETPLACE_RUNTIME_CODE_HASH,
} from "@/lib/arc/marketplace-bytecode";
import { tryMarketplaceAddress } from "@/lib/arc/marketplace";
import { getNetworkConfig } from "@/lib/config/networks";

type Deployment = {
  tier: string;
  chainId: number;
  address: Address;
  txHash: Hash;
  deployer: Address;
  verified: boolean;
  practice: boolean;
  at: string;
};

const STORAGE_KEY = "arcive:marketplace-deployment";
const SAFETY_MARGIN = 1.3; // gas estimates vary a little between estimate and inclusion

const noopSubscribe = () => () => undefined;

function parseDeployment(raw: string | null): Deployment | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Deployment;
  } catch {
    return null;
  }
}

function usdc(wei: bigint | undefined, digits = 4) {
  if (wei === undefined) return "…";
  return `${Number(formatUnits(wei, 18)).toFixed(digits)} USDC`;
}

/**
 * Deploys ArciveMarketplace from the user's own Arc wallet: the wallet shows the transaction and the user
 * approves it there. ARCIVE never holds a key. Afterwards the page reads the new contract's code from the
 * chain and checks it is exactly the ARCIVE contract compiled from this repository.
 */
export function DeployMarketplace() {
  const network = getNetworkConfig().arc;
  const configured = tryMarketplaceAddress();
  // On Testnet a practice copy can always be deployed, to rehearse the flow with test USDC. Mainnet deploys once.
  const rehearsal = network.tier === "testnet" && !!configured;
  const locked = !!configured && !rehearsal;
  const { address, status } = useAccount();
  const walletChainId = useChainId();
  const onChain = status === "connected" && walletChainId === network.chainId;
  const { switchChainAsync, isPending: switching } = useSwitchChain();
  const publicClient = usePublicClient({ chainId: network.chainId });
  const balance = useBalance({ address, chainId: network.chainId, query: { enabled: !!address } });
  const { deployContractAsync } = useDeployContract();

  const [connectOpen, setConnectOpen] = React.useState(false);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [estimate, setEstimate] = React.useState<bigint | undefined>();
  const [phase, setPhase] = React.useState<"idle" | "wallet" | "mining" | "verifying">("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [pendingTx, setPendingTx] = React.useState<Hash | null>(null);
  const [fresh, setDeployment] = React.useState<Deployment | null>(null);
  // A deployment made earlier in this browser (read after hydration, so server and client markup agree).
  const stored = React.useSyncExternalStore(
    noopSubscribe,
    () => window.localStorage.getItem(`${STORAGE_KEY}:${network.tier}`),
    () => null,
  );
  const deployment = fresh ?? parseDeployment(stored);

  // Cost estimate from the chain: gas for this exact deployment times the current gas price.
  React.useEffect(() => {
    if (!publicClient || !address) return;
    let cancelled = false;
    (async () => {
      try {
        const [gas, price] = await Promise.all([
          publicClient.estimateGas({ account: address, data: deployData(address) }),
          publicClient.getGasPrice(),
        ]);
        if (!cancelled) setEstimate(BigInt(Math.ceil(Number(gas * price) * SAFETY_MARGIN)));
      } catch {
        if (!cancelled) setEstimate(undefined);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicClient, address]);

  const enoughFunds = balance.data && estimate !== undefined ? balance.data.value > estimate : undefined;

  async function deploy() {
    if (!address || !publicClient) return;
    setConfirmOpen(false);
    setError(null);
    try {
      setPhase("wallet");
      const hash = await deployContractAsync({
        abi: MARKETPLACE_CONSTRUCTOR_ABI,
        bytecode: MARKETPLACE_CREATION_BYTECODE,
        args: [address, address, 0],
        chainId: network.chainId,
      });
      setPendingTx(hash);
      setPhase("mining");
      const receipt = await publicClient.waitForTransactionReceipt({ hash, confirmations: 1, timeout: 180_000 });
      if (receipt.status !== "success" || !receipt.contractAddress) {
        throw new Error("The deployment transaction was included but did not succeed. No contract was created.");
      }
      setPhase("verifying");
      const code = await publicClient.getCode({ address: receipt.contractAddress });
      const verified = !!code && keccak256(code) === MARKETPLACE_RUNTIME_CODE_HASH;
      const result: Deployment = {
        tier: network.tier,
        chainId: network.chainId,
        address: getAddress(receipt.contractAddress),
        txHash: hash,
        deployer: address,
        verified,
        practice: rehearsal,
        at: new Date().toISOString(),
      };
      window.localStorage.setItem(`${STORAGE_KEY}:${network.tier}`, JSON.stringify(result));
      setDeployment(result);
      setPendingTx(null);
      toast.success(verified ? "Marketplace deployed and verified." : "Contract deployed, but its code did not match.");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(/rejected|denied/i.test(message) ? "You declined the transaction in your wallet. Nothing was spent." : message.split("\n")[0]);
    } finally {
      setPhase("idle");
    }
  }

  const busy = phase !== "idle";
  const explorer = network.explorerUrl;

  return (
    <div className="flex flex-col gap-5">
      {configured ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" /> The marketplace is already live on {network.name}
            </CardTitle>
            <CardDescription>
              ARCIVE uses the contract at <span className="break-all font-mono">{configured}</span>.{" "}
              {rehearsal
                ? "You can still deploy a practice copy below to rehearse the steps with test USDC. ARCIVE keeps using the contract above."
                : "There is nothing to deploy."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {deployment ? <DeploymentResult deployment={deployment} explorer={explorer} /> : null}

      <Card>
        <CardHeader>
          <CardTitle>Deploy on {network.name}</CardTitle>
          <CardDescription>
            Your Arc wallet sends one transaction that creates the ARCIVE Access Marketplace. You approve it in your
            wallet; ARCIVE never holds your keys. You become the contract owner.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Step n={1} title="Network" done>
            <p className="mb-2 text-sm text-muted-foreground">
              Deploys to the network ARCIVE is on now: <strong className="text-foreground">{network.name}</strong>.
            </p>
            <NetworkSwitch compact className="max-w-md" />
          </Step>

          <Step n={2} title="Arc wallet" done={onChain}>
            {status !== "connected" ? (
              <Button variant="outline" size="sm" onClick={() => setConnectOpen(true)}>
                <Wallet className="h-4 w-4" /> Connect Arc wallet
              </Button>
            ) : walletChainId !== network.chainId ? (
              <Button
                variant="outline"
                size="sm"
                disabled={switching}
                onClick={() => switchChainAsync({ chainId: network.chainId }).catch(() => undefined)}
              >
                {switching ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Switch wallet to {network.name}
              </Button>
            ) : (
              <p className="break-all font-mono text-sm">{address}</p>
            )}
          </Step>

          <Step n={3} title="Cost" done={enoughFunds === true}>
            <dl className="grid max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-muted-foreground">Estimated fee</dt>
              <dd>{address ? (estimate !== undefined ? `about ${usdc(estimate)}` : "…") : "Connect your wallet"}</dd>
              <dt className="text-muted-foreground">Your balance</dt>
              <dd>{address ? usdc(balance.data?.value) : "Connect your wallet"}</dd>
              <dt className="text-muted-foreground">Owner and fee recipient</dt>
              <dd>Your wallet</dd>
              <dt className="text-muted-foreground">Protocol fee</dt>
              <dd>0% (sellers keep the full price)</dd>
            </dl>
            {enoughFunds === false ? (
              <p className="mt-2 text-sm text-destructive">Not enough USDC in this wallet on {network.name} to pay the fee.</p>
            ) : null}
          </Step>

          {error ? (
            <p className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /> {error}
            </p>
          ) : null}

          {pendingTx ? (
            <a
              className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline"
              href={`${explorer}/tx/${pendingTx}`}
              target="_blank"
              rel="noreferrer"
            >
              View transaction <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : null}

          <div>
            <Button disabled={!onChain || busy || enoughFunds === false || locked} onClick={() => setConfirmOpen(true)}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              {phase === "wallet"
                ? "Approve in your wallet…"
                : phase === "mining"
                  ? "Waiting for the transaction…"
                  : phase === "verifying"
                    ? "Checking the contract…"
                    : rehearsal
                      ? "Deploy a practice copy"
                      : "Deploy marketplace"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Deploy on {network.name}?</DialogTitle>
            <DialogDescription>Your wallet will ask you to approve one transaction.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-2 text-sm">
            <li>
              It costs about <strong>{usdc(estimate)}</strong>
              {network.tier === "mainnet" ? " of real USDC" : " of test USDC"}, paid from{" "}
              <span className="font-mono">{address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "your wallet"}</span>.
            </li>
            <li>A deployed contract cannot be undone. If you need a new one later, you deploy again.</li>
            <li>Your wallet becomes the owner, with a 0% fee.</li>
          </ul>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button onClick={deploy}>
              <Rocket className="h-4 w-4" /> Continue to wallet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ArcConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
    </div>
  );
}

/** Creation code plus constructor arguments: owner and fee recipient are the deployer, fee 0 bps. */
function deployData(owner: Address) {
  return encodeDeployData({ abi: MARKETPLACE_CONSTRUCTOR_ABI, bytecode: MARKETPLACE_CREATION_BYTECODE, args: [owner, owner, 0] });
}

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="flex gap-3">
      <span
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${
          done ? "border-success/60 bg-success/15 text-success" : "border-border text-muted-foreground"
        }`}
      >
        {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="mb-1.5 text-sm font-medium">{title}</h3>
        {children}
      </div>
    </section>
  );
}

function DeploymentResult({ deployment, explorer }: { deployment: Deployment; explorer: string }) {
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success("Copied."),
      () => toast.error("Could not copy."),
    );
  return (
    <Card className={deployment.verified ? "border-success/50" : "border-destructive/50"}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {deployment.verified ? (
            <ShieldCheck className="h-5 w-5 text-success" />
          ) : (
            <XCircle className="h-5 w-5 text-destructive" />
          )}
          {deployment.verified
            ? deployment.practice
              ? "Practice copy deployed"
              : "Marketplace deployed"
            : "Deployed, but the code did not match"}
          <Badge variant={deployment.verified ? "success" : "muted"}>
            {deployment.verified ? "Code verified" : "Not verified"}
          </Badge>
        </CardTitle>
        <CardDescription>
          {!deployment.verified
            ? "The code at this address is not the ARCIVE marketplace. Do not use it."
            : deployment.practice
              ? "The rehearsal worked: the contract on chain is byte for byte the ARCIVE marketplace compiled from this repository. ARCIVE keeps using its existing Testnet contract."
              : "The contract on chain is byte for byte the ARCIVE marketplace compiled from this repository. Send the contract address below to finish setup."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        <Row label="Contract address" value={deployment.address} onCopy={() => copy(deployment.address)} href={`${explorer}/address/${deployment.address}`} />
        <Row label="Transaction" value={deployment.txHash} onCopy={() => copy(deployment.txHash)} href={`${explorer}/tx/${deployment.txHash}`} />
      </CardContent>
    </Card>
  );
}

function Row({ label, value, onCopy, href }: { label: string; value: string; onCopy: () => void; href: string }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
      <span className="w-36 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-all font-mono">{value}</span>
      <span className="flex gap-1">
        <Button variant="ghost" size="sm" onClick={onCopy} aria-label={`Copy ${label.toLowerCase()}`}>
          <Copy className="h-4 w-4" />
        </Button>
        <Button asChild variant="ghost" size="sm" aria-label={`Open ${label.toLowerCase()} in the explorer`}>
          <a href={href} target="_blank" rel="noreferrer">
            <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      </span>
    </div>
  );
}
