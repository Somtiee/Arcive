"use client";

import { useConnectWallet, useCurrentWallet, useDisconnectWallet, useWallets } from "@mysten/dapp-kit";
import { coinWithBalance, Transaction } from "@mysten/sui/transactions";
import { isValidSuiAddress } from "@mysten/sui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Unlink,
  XCircle,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { parseUnits } from "viem";
import { useAccount } from "wagmi";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getNetworkConfig } from "@/lib/config/networks";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { useProfileStore } from "@/lib/profile/store";
import { readFileIndex, updateFileIndex } from "@/lib/storage/file-index";
import { getStorageProfile } from "@/lib/storage/profile";
import { recoverOwnedFiles } from "@/lib/storage/recovery";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { ARCIVE_KEY_WALLET_NAME } from "@/lib/sui/arcive-key";
import { replaceArciveKey, type RotationFile, type RotationReport, type RotationStep } from "@/lib/sui/arcive-key-rotation";
import { activateKeyNumber, earlierArciveKeyAddresses, exportArciveKey, getKeysForReplacement, unlinkArciveKey } from "@/lib/sui/arcive-key-wallet";
import { getSuiClient } from "@/lib/sui/client";
import { buildLinkChallenge, verifyLinkChallenge } from "@/lib/sui/link-identity";
import { querySentTransactionEvents } from "@/lib/sui/queries";
import { useArciveKey } from "@/lib/sui/use-arcive-key";
import { useSuiTransactionExecutor } from "@/lib/sui/use-transaction-executor";
import { getSuiBalance, getWALBalance } from "@/lib/sui/wallet";
import { getWalCoinType } from "@/lib/sui/walrus-network";
import { shortenAddress } from "@/lib/utils";

const DECIMALS = 9;
const BASE = BigInt(10) ** BigInt(DECIMALS);
/** SUI kept back for gas when sending "all" is not used. */
const MIN_SUI_FOR_REPLACE = BigInt(10_000_000); // 0.01 SUI

const fmt = (base: bigint, digits = 4) => (Number(base) / Number(BASE)).toFixed(digits);
const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied.`),
    () => toast.error("Could not copy."),
  );
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0];

function explorer(kind: "tx" | "account", id: string) {
  return `${getNetworkConfig().sui.explorerUrl}/${kind}/${id}`;
}

/** The Wallet tab: the ARCIVE key's balances, receive, send, recent activity and key security. */
export function WalletView() {
  const key = useArciveKey();
  const { address: arcAddress } = useAccount();
  const { currentWallet, isConnected } = useCurrentWallet();
  const wallets = useWallets();
  const { mutateAsync: connect, isPending: connecting } = useConnectWallet();
  const { mutateAsync: disconnect } = useDisconnectWallet();
  const tier = getNetworkConfig().sui.tier;

  const unlock = async () => {
    const arcive = wallets.find((w) => w.name === ARCIVE_KEY_WALLET_NAME);
    if (!arcive) return toast.error("The ARCIVE key is not available in this browser.");
    try {
      if (isConnected && currentWallet?.name !== ARCIVE_KEY_WALLET_NAME) await disconnect();
      await connect({ wallet: arcive });
    } catch (error) {
      toast.error(`ARCIVE key not unlocked: ${errorText(error)}`);
    }
  };

  if (!key.connected || !key.suiAddress) {
    const other = isConnected && currentWallet && currentWallet.name !== ARCIVE_KEY_WALLET_NAME ? currentWallet.name : null;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-5 w-5" /> ARCIVE wallet
          </CardTitle>
          <CardDescription>
            Your ARCIVE key is a Sui wallet that belongs to your Arc account. Any browser where you connect the same Arc
            wallet unlocks the same key with one signature.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!arcAddress ? (
            <p className="text-sm text-muted-foreground">Connect your Arc wallet first: the ARCIVE key is created from it.</p>
          ) : (
            <>
              {other ? (
                <p className="text-sm text-muted-foreground">
                  You are using <strong className="text-foreground">{other}</strong> as your Sui wallet. This tab manages the
                  ARCIVE key; switching does not touch {other}.
                </p>
              ) : (
                <p className="text-sm text-muted-foreground">Your Arc wallet will ask you to sign the &ldquo;ARCIVE key&rdquo; message.</p>
              )}
              <div>
                <Button onClick={() => void unlock()} disabled={connecting}>
                  {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  {other ? "Switch to ARCIVE key" : "Unlock with Arc wallet"}
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    );
  }

  return <UnlockedWallet address={key.suiAddress} keyNumber={key.keyNumber ?? 1} tier={tier} />;
}

function UnlockedWallet({ address, keyNumber, tier }: { address: string; keyNumber: number; tier: string }) {
  const queryClient = useQueryClient();
  const balances = useQuery({
    queryKey: ["arcive-wallet", "balances", tier, address],
    queryFn: async () => {
      const [sui, wal] = await Promise.all([getSuiBalance(address), getWALBalance(address)]);
      return { sui: sui.totalMist, wal: wal.totalMist };
    },
    refetchInterval: 15_000,
  });
  const activity = useQuery({
    queryKey: ["arcive-wallet", "activity", tier, address],
    queryFn: async () => (await querySentTransactionEvents(address, { limit: 8 })).data.map((row) => row.digest),
    refetchInterval: 30_000,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["arcive-wallet"] });
  const network = tier === "mainnet" ? "Mainnet" : "Testnet";

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2">
            <KeyRound className="h-5 w-5" /> ARCIVE wallet
            <Badge variant={tier === "mainnet" ? "primary" : "warning"}>Sui {network}</Badge>
            <Badge variant="muted">Key #{keyNumber}</Badge>
          </CardTitle>
          <CardDescription>A Sui wallet created from your Arc wallet. It pays for Walrus storage and Sui fees.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <BalanceTile label="SUI" value={balances.data?.sui} loading={balances.isLoading} hint="Sui fees" />
            <BalanceTile label="WAL" value={balances.data?.wal} loading={balances.isLoading} hint="Walrus storage" />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <ArrowDownLeft className="h-3.5 w-3.5" /> Receive on Sui {network}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs">{address}</code>
              <Button variant="outline" size="sm" onClick={() => void copy(address, "Address")}>
                <Copy className="h-4 w-4" /> Copy
              </Button>
              <Button variant="ghost" size="sm" asChild>
                <a href={explorer("account", address)} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-4 w-4" /> Explorer
                </a>
              </Button>
              <Button variant="ghost" size="sm" onClick={refresh} aria-label="Refresh balances">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {tier === "mainnet"
                ? "Send SUI and WAL here from any Sui wallet or exchange that supports Sui Mainnet."
                : "On Testnet, get SUI from the Sui faucet and WAL from the Walrus faucet."}
            </p>
          </div>
        </CardContent>
      </Card>

      <SendCard address={address} balances={balances.data} network={network} onSent={refresh} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Recent activity</CardTitle>
          <CardDescription>Transactions this key signed on Sui {network}, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {activity.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : activity.data && activity.data.length > 0 ? (
            <ul className="flex flex-col divide-y divide-border">
              {activity.data.map((digest) => (
                <li key={digest} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="flex items-center gap-2 font-mono text-xs">
                    <ArrowUpRight className="h-3.5 w-3.5 text-muted-foreground" /> {digest.slice(0, 10)}…{digest.slice(-6)}
                  </span>
                  <a className="text-xs text-primary hover:underline" href={explorer("tx", digest)} target="_blank" rel="noreferrer">
                    View
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No transactions yet.</p>
          )}
        </CardContent>
      </Card>

      <SecurityCard address={address} keyNumber={keyNumber} suiBalance={balances.data?.sui} onChanged={refresh} />
    </div>
  );
}

function BalanceTile({ label, value, loading, hint }: { label: string; value?: bigint; loading: boolean; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-2xl font-semibold tabular-nums">{loading ? "…" : value !== undefined ? fmt(value) : "n/a"}</div>
      <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
    </div>
  );
}

type Token = "SUI" | "WAL";

function SendCard({
  address,
  balances,
  network,
  onSent,
}: {
  address: string;
  balances?: { sui: bigint; wal: bigint };
  network: string;
  onSent: () => void;
}) {
  const execute = useSuiTransactionExecutor();
  const [token, setToken] = React.useState<Token>("SUI");
  const [to, setTo] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [sendAll, setSendAll] = React.useState(false);
  const [confirming, setConfirming] = React.useState(false);
  const [sending, setSending] = React.useState(false);

  const recipient = to.trim();
  const recipientValid = isValidSuiAddress(recipient);
  let base: bigint | null = null;
  try {
    base = amount.trim() ? parseUnits(amount.trim(), DECIMALS) : null;
  } catch {
    base = null;
  }
  const available = token === "SUI" ? balances?.sui : balances?.wal;
  const amountError =
    sendAll && token === "SUI"
      ? null
      : base === null || base <= BigInt(0)
        ? "Enter an amount."
        : available !== undefined && base > available
          ? `More than the ${fmt(available)} ${token} available.`
          : null;
  const canSend = recipientValid && !amountError && !sending;

  const setMax = () => {
    if (!balances) return;
    if (token === "SUI") {
      setSendAll(true);
      setAmount(fmt(balances.sui, 9));
    } else {
      setSendAll(false);
      setAmount(fmt(balances.wal, 9));
    }
  };

  const send = async () => {
    setSending(true);
    try {
      const tx = new Transaction();
      if (token === "SUI") {
        if (sendAll) tx.transferObjects([tx.gas], recipient);
        else tx.transferObjects([tx.splitCoins(tx.gas, [base!])], recipient);
      } else {
        tx.transferObjects([coinWithBalance({ type: await getWalCoinType(), balance: base! })], recipient);
      }
      const { digest } = await execute.executeTransaction(tx);
      toast.success(`Sent ${sendAll && token === "SUI" ? "all SUI (minus the fee)" : `${amount.trim()} ${token}`}.`, {
        action: { label: "View", onClick: () => window.open(explorer("tx", digest), "_blank", "noreferrer") },
      });
      setConfirming(false);
      setAmount("");
      setSendAll(false);
      onSent();
    } catch (error) {
      toast.error(`Not sent: ${errorText(error)}`);
    } finally {
      setSending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowUpRight className="h-4 w-4" /> Send
        </CardTitle>
        <CardDescription>Send SUI or WAL from your ARCIVE key to any Sui {network} address.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex gap-2" role="radiogroup" aria-label="Token">
          {(["SUI", "WAL"] as const).map((t) => (
            <Button
              key={t}
              type="button"
              role="radio"
              aria-checked={token === t}
              variant={token === t ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setToken(t);
                setSendAll(false);
                setAmount("");
              }}
            >
              {t}
            </Button>
          ))}
        </div>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="text-muted-foreground">Recipient Sui address</span>
          <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" spellCheck={false} className="font-mono text-xs" />
          {recipient && !recipientValid ? <span className="text-xs text-destructive">That is not a Sui address.</span> : null}
          {recipientValid && recipient.toLowerCase() === address.toLowerCase() ? (
            <span className="text-xs text-warning">This is your own ARCIVE key address.</span>
          ) : null}
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="flex items-center justify-between text-muted-foreground">
            Amount ({token})
            <button type="button" className="text-xs text-primary hover:underline" onClick={setMax} disabled={!balances}>
              Max{available !== undefined ? `: ${fmt(available)}` : ""}
            </button>
          </span>
          <Input
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setSendAll(false);
            }}
            inputMode="decimal"
            placeholder="0.0"
          />
          {sendAll && token === "SUI" ? (
            <span className="text-xs text-muted-foreground">Sends all SUI. The network fee is taken from it.</span>
          ) : amount && amountError ? (
            <span className="text-xs text-destructive">{amountError}</span>
          ) : null}
        </label>
        <div>
          <Button disabled={!canSend} onClick={() => setConfirming(true)}>
            <ArrowUpRight className="h-4 w-4" /> Review send
          </Button>
        </div>
      </CardContent>
      <Dialog open={confirming} onOpenChange={(open) => (!sending ? setConfirming(open) : undefined)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send {sendAll && token === "SUI" ? "all SUI" : `${amount.trim()} ${token}`}?</DialogTitle>
            <DialogDescription>Transfers on Sui cannot be reversed. Check the address.</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Network</dt>
            <dd>Sui {network}</dd>
            <dt className="text-muted-foreground">From</dt>
            <dd className="font-mono text-xs">{shortenAddress(address)}</dd>
            <dt className="text-muted-foreground">To</dt>
            <dd className="break-all font-mono text-xs">{recipient}</dd>
            <dt className="text-muted-foreground">Amount</dt>
            <dd>{sendAll && token === "SUI" ? "All SUI, minus the network fee" : `${amount.trim()} ${token}`}</dd>
          </dl>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={sending}>
              Cancel
            </Button>
            <Button onClick={() => void send()} disabled={sending}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUpRight className="h-4 w-4" />} Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function SecurityCard({
  address,
  keyNumber,
  suiBalance,
  onChanged,
}: {
  address: string;
  keyNumber: number;
  suiBalance?: bigint;
  onChanged: () => void;
}) {
  const [dialog, setDialog] = React.useState<"export" | "unlink" | "replace" | null>(null);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4" /> Security
        </CardTitle>
        <CardDescription>Your ARCIVE key is a hot wallet held in this browser tab while you use it.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1.5 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
          <li className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            Only sign the &ldquo;ARCIVE key&rdquo; message on ARCIVE. Anyone with that signature controls your ARCIVE keys.
          </li>
          <li className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            Keep only small amounts of SUI and WAL on it, enough for your storage.
          </li>
        </ul>
        <div className="grid gap-3 md:grid-cols-3">
          <ActionTile
            icon={<Eye className="h-4 w-4" />}
            title="Export key"
            body="Show the private key to import this wallet into Slush or another Sui wallet."
            action="Export"
            onClick={() => setDialog("export")}
          />
          <ActionTile
            icon={<Unlink className="h-4 w-4" />}
            title="Unlink"
            body="Disconnect the ARCIVE key from ARCIVE in this browser. Your files and funds stay at this address."
            action="Unlink"
            onClick={() => setDialog("unlink")}
          />
          <ActionTile
            icon={<ShieldAlert className="h-4 w-4" />}
            title="Replace key"
            body="Think it leaked? Move your files, storage, WAL and SUI to a new key and retire this one."
            action="Replace"
            destructive
            onClick={() => setDialog("replace")}
          />
        </div>
      </CardContent>
      <ExportDialog open={dialog === "export"} onClose={() => setDialog(null)} />
      <UnlinkDialog open={dialog === "unlink"} onClose={() => setDialog(null)} address={address} onReplace={() => setDialog("replace")} />
      <ReplaceDialog
        open={dialog === "replace"}
        onClose={() => setDialog(null)}
        address={address}
        keyNumber={keyNumber}
        suiBalance={suiBalance}
        onDone={onChanged}
      />
    </Card>
  );
}

function ActionTile(props: { icon: React.ReactNode; title: string; body: string; action: string; destructive?: boolean; onClick: () => void }) {
  return (
    <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-medium">
          {props.icon} {props.title}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{props.body}</p>
      </div>
      <div>
        <Button size="sm" variant={props.destructive ? "destructive" : "outline"} onClick={props.onClick}>
          {props.action}
        </Button>
      </div>
    </div>
  );
}

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [understood, setUnderstood] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const close = () => {
    setUnderstood(false);
    setSecret(null);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning" /> Export your ARCIVE key
          </DialogTitle>
          <DialogDescription>
            This shows the private key itself. You can import it into a Sui wallet such as Slush (Add account, Import private
            key) to manage the same address there.
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>Anyone who sees this key can take every coin and file it controls. ARCIVE cannot undo that.</li>
          <li>Never paste it into a website, a chat or a form. No one from ARCIVE will ever ask for it.</li>
          <li>Make sure no one can see your screen.</li>
        </ul>
        {secret ? (
          <div className="flex flex-col gap-2">
            <code className="break-all rounded-md border border-destructive/40 bg-destructive/10 p-3 font-mono text-xs">{secret}</code>
            <Button variant="outline" size="sm" onClick={() => void copy(secret, "Private key")}>
              <Copy className="h-4 w-4" /> Copy private key
            </Button>
          </div>
        ) : (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            I understand that anyone with this key controls its funds and files.
          </label>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {secret ? "Done" : "Cancel"}
          </Button>
          {secret ? null : (
            <Button
              variant="destructive"
              disabled={!understood}
              onClick={() => {
                const value = exportArciveKey();
                if (value) setSecret(value);
                else toast.error("The ARCIVE key is not loaded in this tab.");
              }}
            >
              <Eye className="h-4 w-4" /> Show private key
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UnlinkDialog({ open, onClose, address, onReplace }: { open: boolean; onClose: () => void; address: string; onReplace: () => void }) {
  const profile = useActiveProfile();
  const setLinkedSui = useProfileStore((s) => s.setLinkedSui);
  const { mutateAsync: disconnect } = useDisconnectWallet();
  const unlink = async () => {
    await disconnect().catch(() => undefined);
    unlinkArciveKey();
    if (profile?.linkedSui?.address.toLowerCase() === address.toLowerCase()) setLinkedSui(null);
    toast.success("ARCIVE key unlinked. Connect it again from the Sui wallet list whenever you like.");
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Unlink className="h-5 w-5" /> Unlink the ARCIVE key?
          </DialogTitle>
          <DialogDescription>ARCIVE stops using this key in this browser.</DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>It is disconnected, its Sui link is removed from your profile, and it no longer unlocks automatically.</li>
          <li>Your files, storage and coins stay at {shortenAddress(address)}. Nothing is deleted on chain.</li>
          <li>
            Your Arc wallet can always recreate this key. If you think it leaked, <strong>replace it</strong> instead so
            everything moves to a new key.
          </li>
        </ul>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="outline" onClick={onReplace}>
            Replace instead
          </Button>
          <Button variant="destructive" onClick={() => void unlink()}>
            <Unlink className="h-4 w-4" /> Unlink
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReplaceDialog({
  open,
  onClose,
  address,
  keyNumber,
  suiBalance,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  address: string;
  keyNumber: number;
  suiBalance?: bigint;
  onDone: () => void;
}) {
  const profile = useActiveProfile();
  const setLinkedSui = useProfileStore((s) => s.setLinkedSui);
  const engine = useStorageEngine();
  const [steps, setSteps] = React.useState<RotationStep[]>([]);
  const [running, setRunning] = React.useState(false);
  const [report, setReport] = React.useState<
    (RotationReport & { newAddress: string; nextNumber: number; linked: boolean; oldSecret: string }) | null
  >(null);
  const [oldSecret, setOldSecret] = React.useState<string | null>(null);
  const [understood, setUnderstood] = React.useState(false);
  const lowSui = suiBalance !== undefined && suiBalance < MIN_SUI_FOR_REPLACE;
  // After a replacement the wallet already shows the new key: keep describing the one that was replaced.
  const shown = report ? report.nextNumber - 1 : keyNumber;

  const close = () => {
    if (running) return;
    setSteps([]);
    setReport(null);
    setOldSecret(null);
    setUnderstood(false);
    onClose();
  };

  const track = (step: RotationStep) =>
    setSteps((all) => {
      const i = all.findIndex((s) => s.label === step.label);
      return i === -1 ? [...all, step] : all.map((s, j) => (j === i ? step : s));
    });

  const run = async () => {
    const keys = getKeysForReplacement();
    if (!keys || keys.current.toSuiAddress() !== address) return toast.error("Unlock the ARCIVE key first.");
    setRunning(true);
    setSteps([]);
    const tier = getNetworkConfig().sui.tier;
    const oldAddress = keys.current.toSuiAddress();
    const newAddress = keys.next.toSuiAddress();
    try {
      // Files this key owns: the local list, plus anything the chain knows that this browser does not.
      track({ label: "Find your files", state: "running" });
      const byId = new Map<string, RotationFile>();
      for (const file of readFileIndex(tier, oldAddress).files) {
        byId.set(file.morseFileId, { morseFileId: file.morseFileId, encrypted: file.encryption === "seal", label: file.name });
      }
      try {
        const adapter = await engine.createAdapter();
        for (const file of await recoverOwnedFiles(adapter, oldAddress, earlierArciveKeyAddresses(oldAddress))) {
          if (!byId.has(file.morseFileId)) {
            byId.set(file.morseFileId, { morseFileId: file.morseFileId, encrypted: file.encryption === "seal", label: file.name });
          }
        }
      } catch {
        // Chain lookup failed: move the files this browser knows about.
      }
      track({ label: "Find your files", state: "done", detail: `${byId.size} file${byId.size === 1 ? "" : "s"}` });

      const result = await replaceArciveKey({
        client: getSuiClient(),
        morse: getStorageProfile().morse,
        walCoinType: await getWalCoinType(),
        oldKey: keys.current,
        newKey: keys.next,
        files: [...byId.values()],
        onStep: track,
      });

      // Carry the local file list (names, folders) over to the new key.
      const moved = new Set(result.movedFiles.map((f) => f.morseFileId));
      const old = readFileIndex(tier, oldAddress);
      updateFileIndex(tier, newAddress, (state) => {
        const known = new Set(state.files.map((f) => f.morseFileId));
        const files = old.files
          .filter((f) => moved.has(f.morseFileId) && !known.has(f.morseFileId))
          .map((f) => ({ ...f, ownerSuiAddress: newAddress }));
        const folderIds = new Set(state.folders.map((f) => f.id));
        return { ...state, files: [...state.files, ...files], folders: [...state.folders, ...old.folders.filter((f) => !folderIds.has(f.id))] };
      });
      updateFileIndex(tier, oldAddress, (state) => ({ ...state, files: state.files.filter((f) => !moved.has(f.morseFileId)) }));

      // Switch to the new key and link it to the Arc profile with a fresh, verified signature.
      activateKeyNumber(keys.nextNumber);
      let linked = false;
      if (profile) {
        track({ label: "Link the new key to your Arc profile", state: "running" });
        try {
          const challenge = buildLinkChallenge(profile.arcCaip10, newAddress);
          const { signature } = await keys.next.signPersonalMessage(challenge.bytes);
          await verifyLinkChallenge(challenge, signature, newAddress);
          setLinkedSui({ address: newAddress, tier, linkedAt: Date.now(), verified: true });
          linked = true;
          track({ label: "Link the new key to your Arc profile", state: "done" });
        } catch (error) {
          track({ label: "Link the new key to your Arc profile", state: "failed", detail: errorText(error) });
        }
      }
      setReport({ ...result, newAddress, nextNumber: keys.nextNumber, linked, oldSecret: keys.current.getSecretKey() });
      onDone();
    } catch (error) {
      toast.error(`Replacement stopped: ${errorText(error)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-destructive" /> Replace ARCIVE key #{shown}
          </DialogTitle>
          <DialogDescription>Moves everything this key controls to ARCIVE key #{shown + 1}, then retires #{shown}.</DialogDescription>
        </DialogHeader>
        {report ? (
          <div className="flex flex-col gap-3 text-sm">
            <p>
              You now use <strong>ARCIVE key #{report.nextNumber}</strong> ({shortenAddress(report.newAddress)}).{" "}
              {report.movedFiles.length} file{report.movedFiles.length === 1 ? "" : "s"} moved
              {report.sweepDigest ? `, plus ${report.movedBlobs} storage objects and all SUI and WAL.` : "."}
            </p>
            {report.failedFiles.length > 0 || report.sweepError || !report.linked ? (
              <div className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
                <p>
                  Some steps did not finish (marked below). Key #{report.nextNumber - 1} still holds what did not move. To move it
                  yourself, import key #{report.nextNumber - 1} into a Sui wallet such as Slush.
                </p>
                {oldSecret ? (
                  <code className="break-all rounded-md border border-destructive/40 bg-destructive/10 p-2 font-mono">{oldSecret}</code>
                ) : (
                  <div>
                    <Button size="sm" variant="outline" onClick={() => setOldSecret(report.oldSecret)}>
                      <Eye className="h-4 w-4" /> Show key #{report.nextNumber - 1} private key
                    </Button>
                  </div>
                )}
              </div>
            ) : null}
            <StepList steps={steps} />
            <p className="text-xs text-muted-foreground">
              {report.digests.length} Sui transaction{report.digests.length === 1 ? "" : "s"}. If someone has the ARCIVE key
              signature from your Arc wallet itself, they can also create new keys: in that case move your funds to a wallet you
              control elsewhere and stop using the ARCIVE key.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 text-sm">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Each of your ARCIVE files is handed to the new key (one or two small Sui transactions per file).</li>
              <li>Your Walrus storage objects, all WAL and all remaining SUI move to the new key in one transaction.</li>
              <li>The new key is linked to your Arc profile. ARCIVE never uses key #{keyNumber} again.</li>
            </ol>
            <p className="text-xs text-muted-foreground">
              Use this if you exported the key and think it leaked. It cannot help if someone has the ARCIVE key signature from
              your Arc wallet: they can create every ARCIVE key, so move your funds to a wallet you control elsewhere instead.
            </p>
            {lowSui ? (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs">
                This key needs at least 0.01 SUI to pay for moving your files and storage. Add some SUI first.
              </p>
            ) : null}
            {steps.length > 0 ? <StepList steps={steps} /> : null}
            {!running ? (
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
                I want to move everything to ARCIVE key #{keyNumber + 1}. Transfers on Sui cannot be reversed.
              </label>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close} disabled={running}>
            {report ? "Done" : "Cancel"}
          </Button>
          {report ? null : (
            <Button variant="destructive" disabled={!understood || running || lowSui} onClick={() => void run()}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />} Replace key
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StepList({ steps }: { steps: RotationStep[] }) {
  return (
    <ul className="flex flex-col gap-1 rounded-md border border-border bg-surface p-3 text-xs">
      {steps.map((step) => (
        <li key={step.label} className="flex items-start gap-2">
          {step.state === "running" ? (
            <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin" />
          ) : step.state === "done" ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
          ) : (
            <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
          )}
          <span>
            {step.label}
            {step.detail ? <span className="text-muted-foreground"> · {step.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
