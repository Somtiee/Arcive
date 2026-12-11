"use client";

import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Circle, FileUp, Globe, Loader2, Lock, RotateCcw, Wallet, XCircle } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { suiObjectExplorerUrl, suiTxExplorerUrl } from "@/lib/sui/explorer";
import { formatTokenAmount, insufficientFundsMessage, quoteUpload } from "@/lib/storage/costs";
import { StorageError, toStorageError } from "@/lib/storage/errors";
import { updateFileIndex, upsertFile } from "@/lib/storage/file-index";
import { formatBytes, formatDate, formatDateTime } from "@/lib/storage/format";
import type { ArciveFileRecord, EncryptionMode, UploadStage } from "@/lib/storage/types";
import { UPLOAD_STAGE_LABEL, UPLOAD_STAGE_ORDER } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { MIN_EPOCHS, validateUpload } from "@/lib/storage/validation";
import { cn } from "@/lib/utils";

import { CopyField } from "./copy-field";
import { ReadinessNotice } from "./readiness-notice";
import { useStorageCapabilities } from "./use-capabilities";

type Phase =
  | { kind: "select" }
  | { kind: "running"; stage: UploadStage; done: UploadStage[]; walletAction: string | null }
  | { kind: "done"; record: ArciveFileRecord; verified: boolean }
  | { kind: "failed"; error: StorageError; reached: UploadStage | null };

function parseRecipients(text: string): { valid: string[]; invalid: string[] } {
  const parts = text.split(/[\s,]+/).map((part) => part.trim()).filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of parts) {
    if (isValidSuiAddress(part)) valid.push(normalizeSuiAddress(part));
    else invalid.push(part);
  }
  return { valid: [...new Set(valid)], invalid };
}

export function UploadDialog({
  open,
  onOpenChange,
  folderId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folderId: string | null;
}) {
  const engine = useStorageEngine();
  const { capabilities } = useStorageCapabilities();
  const arcProfile = useActiveProfile();
  const { profile, account } = engine;
  const isMainnet = profile.tier === "mainnet";
  const privateAvailable = capabilities.privateUpload.state === "available";

  const [file, setFile] = React.useState<File | null>(null);
  const [chosenMode, setMode] = React.useState<EncryptionMode | null>(null);
  const [epochs, setEpochs] = React.useState(() => arcProfile?.storage.defaultEpochs ?? 5);
  const [recipientText, setRecipientText] = React.useState("");
  const [mainnetConfirmed, setMainnetConfirmed] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>({ kind: "select" });
  const [dragging, setDragging] = React.useState(false);
  const abortRef = React.useRef<AbortController | null>(null);

  // Private is the default only where it has passed its live check. Public is never preselected, and a
  // private choice is dropped (not downgraded) if the Seal check stops passing.
  const preferred = chosenMode ?? (privateAvailable ? "seal" : null);
  const mode: EncryptionMode | null = preferred === "seal" && !privateAvailable ? null : preferred;

  const reset = React.useCallback(() => {
    setFile(null);
    setRecipientText("");
    setMode(null);
    setMainnetConfirmed(false);
    setPhase({ kind: "select" });
  }, []);

  const running = phase.kind === "running";
  const close = (next: boolean) => {
    if (!next && running) return; // cancel first
    onOpenChange(next);
    if (!next) setTimeout(reset, 200);
  };

  const recipients = parseRecipients(recipientText);
  const quote = useQuery({
    queryKey: ["upload-quote", profile.tier, account?.address, file?.size, mode, epochs],
    enabled: Boolean(open && file && mode && account && epochs >= MIN_EPOCHS),
    staleTime: 30_000,
    queryFn: () =>
      quoteUpload({ profile, suiClient: engine.suiClient, owner: account!.address, size: file!.size, mode: mode!, epochs }),
  });
  const maxEpochs = quote.data?.timing.maxEpochsAhead ?? null;

  const issues = file && mode
    ? validateUpload(
        { name: file.name, size: file.size, mimeType: file.type, mode, epochs },
        { tier: profile.tier, privateStorageAvailable: privateAvailable, maxEpochs, mainnetConfirmed },
      )
    : [];
  const fundsMessage = quote.data ? insufficientFundsMessage(quote.data) : null;
  const canStart =
    Boolean(file && mode) &&
    engine.readiness.ready &&
    issues.length === 0 &&
    recipients.invalid.length === 0 &&
    quote.isSuccess &&
    !fundsMessage &&
    (mode !== "seal" || capabilities.privateUpload.state === "available") &&
    capabilities.publicUpload.state === "available";

  const start = async () => {
    if (!file || !mode || !canStart) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const done: UploadStage[] = [];
    let current: UploadStage | null = null;
    setPhase({ kind: "running", stage: "preparing", done: [], walletAction: null });
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const adapter = await engine.createAdapter(({ action }) =>
        setPhase((prev) => (prev.kind === "running" ? { ...prev, walletAction: action } : prev)),
      );
      const outcome = await adapter.upload({
        file: { name: file.name, mimeType: file.type || "application/octet-stream", bytes },
        mode,
        epochs,
        ownerArcAddress: engine.arcAddress,
        recipients: mode === "seal" ? recipients.valid : [],
        folderId,
        signal: controller.signal,
        onStage: ({ stage }) => {
          if (current && current !== stage && !done.includes(current)) done.push(current);
          current = stage;
          setPhase({ kind: "running", stage, done: [...done], walletAction: null });
        },
      });
      updateFileIndex(profile.tier, outcome.record.ownerSuiAddress, (state) => upsertFile(state, outcome.record));
      setPhase({ kind: "done", record: outcome.record, verified: outcome.verified });
    } catch (error) {
      setPhase({ kind: "failed", error: toStorageError(error), reached: current });
    } finally {
      abortRef.current = null;
    }
  };

  const stages = UPLOAD_STAGE_ORDER.filter((stage) => mode === "seal" || stage !== "encrypting");

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload a file</DialogTitle>
          <DialogDescription>
            Stored on Walrus {profile.shortLabel} and registered on Sui through Morse.
          </DialogDescription>
        </DialogHeader>

        {phase.kind === "select" ? (
          <div className="flex flex-col gap-4">
            <ReadinessNotice readiness={engine.readiness} />

            <label
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                const dropped = event.dataTransfer.files?.[0];
                if (dropped) setFile(dropped);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition",
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-border-strong",
              )}
            >
              <FileUp className="h-6 w-6 text-primary" />
              {file ? (
                <span className="text-sm">
                  <span className="font-medium">{file.name}</span>{" "}
                  <span className="text-muted-foreground">({formatBytes(file.size)})</span>
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">Drop a file here or click to choose one</span>
              )}
              <input type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>

            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">Storage mode</legend>
              <ModeOption
                selected={mode === "seal"}
                disabled={!privateAvailable}
                onSelect={() => setMode("seal")}
                icon={<Lock className="h-4 w-4" />}
                title="Private (Seal encrypted)"
                description={
                  privateAvailable
                    ? "Encrypted in your browser before upload. Only you and recipients you add can decrypt. The filename is hidden inside the ciphertext."
                    : capabilities.privateUpload.detail
                }
              />
              <ModeOption
                selected={mode === "none"}
                onSelect={() => setMode("none")}
                icon={<Globe className="h-4 w-4" />}
                title="Public"
                description="Not encrypted. Anyone who has the blob ID can download it from any Walrus aggregator."
              />
            </fieldset>

            {mode === "seal" ? (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="upload-recipients" className="text-sm font-medium">
                  Recipients <span className="font-normal text-muted-foreground">(optional, Sui addresses)</span>
                </label>
                <Input
                  id="upload-recipients"
                  value={recipientText}
                  placeholder="0x… , 0x…"
                  onChange={(event) => setRecipientText(event.target.value)}
                />
                {recipients.invalid.length > 0 ? (
                  <p className="text-xs text-destructive">Not a Sui address: {recipients.invalid.join(", ")}</p>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="upload-epochs" className="text-sm font-medium">
                Storage duration (Walrus epochs)
              </label>
              <div className="flex items-center gap-3">
                <Input
                  id="upload-epochs"
                  type="number"
                  min={MIN_EPOCHS}
                  max={maxEpochs ?? undefined}
                  value={epochs}
                  onChange={(event) => setEpochs(Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                  className="w-28"
                />
                <span className="text-xs text-muted-foreground">
                  {quote.data
                    ? `${quote.data.expiresAtMs ? `Until about ${formatDate(quote.data.expiresAtMs)}` : "Expiry date unknown"} · max ${quote.data.timing.maxEpochsAhead} epochs`
                    : "Expiry is calculated from the live Walrus epoch."}
                </span>
              </div>
            </div>

            {file && mode ? <QuotePanel updatedAt={quote.dataUpdatedAt} quote={quote.data} loading={quote.isFetching} error={quote.error} fundsMessage={fundsMessage} /> : null}

            {isMainnet ? (
              <label className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={mainnetConfirmed}
                  onChange={(event) => setMainnetConfirmed(event.target.checked)}
                />
                <span>
                  I understand this is a <strong>Mainnet</strong> transaction that spends real SUI and WAL, and that this
                  file will be <strong>public</strong>.
                </span>
              </label>
            ) : null}

            {issues.length > 0 ? (
              <ul className="list-disc space-y-0.5 pl-5 text-xs text-destructive">
                {issues.map((issue) => (
                  <li key={issue.message}>{issue.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {phase.kind === "running" || phase.kind === "failed" ? (
          <ol className="flex flex-col gap-2" aria-live="polite">
            {stages.map((stage) => {
              const current = phase.kind === "running" ? phase.stage : phase.reached;
              const isDone =
                phase.kind === "running"
                  ? phase.done.includes(stage) || (current !== null && stages.indexOf(stage) < stages.indexOf(current))
                  : current !== null && stages.indexOf(stage) < stages.indexOf(current);
              const isCurrent = stage === current;
              const failed = phase.kind === "failed" && isCurrent;
              return (
                <li key={stage} className="flex items-center gap-2.5 text-sm">
                  {failed ? (
                    <XCircle className="h-4 w-4 text-destructive" />
                  ) : isDone ? (
                    <CheckCircle2 className="h-4 w-4 text-success" />
                  ) : isCurrent ? (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  ) : (
                    <Circle className="h-4 w-4 text-muted-foreground/50" />
                  )}
                  <span className={cn(!isDone && !isCurrent && "text-muted-foreground")}>{UPLOAD_STAGE_LABEL[stage]}</span>
                </li>
              );
            })}
            {phase.kind === "running" && phase.walletAction ? (
              <li className="mt-1 flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-2.5 text-sm">
                <Wallet className="h-4 w-4 text-primary" /> Waiting for your wallet: {phase.walletAction}
              </li>
            ) : null}
          </ol>
        ) : null}

        {phase.kind === "failed" ? (
          <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">
            <p className="font-medium text-destructive">Upload failed</p>
            <p className="mt-1">{phase.error.message}</p>
            {phase.error.detail?.blobId ? (
              <p className="mt-1 font-mono text-xs text-muted-foreground">Blob {phase.error.detail.blobId}</p>
            ) : null}
            <p className="mt-1 text-xs text-muted-foreground">
              {phase.error.retryable ? "This is a temporary problem. It is safe to try again." : `Reason: ${phase.error.code}.`}
              {mode === "seal" ? " Nothing was uploaded unencrypted." : ""}
            </p>
          </div>
        ) : null}

        {phase.kind === "done" ? <UploadResult record={phase.record} verified={phase.verified} /> : null}

        <DialogFooter>
          {phase.kind === "select" ? (
            <>
              <Button variant="ghost" onClick={() => close(false)}>
                Cancel
              </Button>
              <Button disabled={!canStart} onClick={start}>
                {isMainnet ? "Upload to Mainnet" : "Upload"}
              </Button>
            </>
          ) : null}
          {phase.kind === "running" ? (
            <Button variant="outline" onClick={() => abortRef.current?.abort()}>
              Cancel upload
            </Button>
          ) : null}
          {phase.kind === "failed" ? (
            <>
              <Button variant="ghost" onClick={() => setPhase({ kind: "select" })}>
                Back
              </Button>
              {phase.error.code !== "validation" && phase.error.code !== "unavailable" ? (
                <Button onClick={() => {
                  if (isMainnet) {
                    setMainnetConfirmed(false);
                    setPhase({ kind: "select" });
                  } else {
                    void start();
                  }
                }}>
                  <RotateCcw className="h-4 w-4" /> {isMainnet ? "Review and retry" : "Retry"}
                </Button>
              ) : null}
            </>
          ) : null}
          {phase.kind === "done" ? (
            <>
              <Button variant="ghost" onClick={reset}>
                Upload another
              </Button>
              <Button onClick={() => close(false)}>Done</Button>
            </>
          ) : null}
        </DialogFooter>
        {phase.kind === "running" ? (
          <p className="text-xs text-muted-foreground">
            Cancelling stops before the next step. A transaction you already approved in your wallet cannot be undone.
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ModeOption({
  selected,
  disabled,
  onSelect,
  icon,
  title,
  description,
}: {
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "flex items-start gap-3 rounded-md border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60",
        selected ? "border-primary bg-primary/5" : "border-border hover:border-border-strong",
      )}
    >
      <span className={cn("mt-0.5", selected ? "text-primary" : "text-muted-foreground")}>{icon}</span>
      <span>
        <span className="block text-sm font-medium">
          {title} {disabled ? <Badge variant="muted">Unavailable</Badge> : null}
        </span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}

function QuotePanel({
  updatedAt,
  quote,
  loading,
  error,
  fundsMessage,
}: {
  updatedAt: number;
  quote: Awaited<ReturnType<typeof quoteUpload>> | undefined;
  loading: boolean;
  error: unknown;
  fundsMessage: string | null;
}) {
  if (!quote) {
    return (
      <div className="rounded-md border border-border p-3 text-xs text-muted-foreground">
        {error ? "Could not load live storage prices or balances. Check your connection and try again." : loading ? "Fetching live prices and balances..." : null}
      </div>
    );
  }
  return (
    <div className="rounded-md border border-border p-3 text-sm">
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        <span className="text-muted-foreground">Walrus storage</span>
        <span className="text-right tabular-nums">{formatTokenAmount(quote.storageWalMist, "WAL")}</span>
        <span className="text-muted-foreground">Upload relay tip</span>
        <span className="text-right tabular-nums">{formatTokenAmount(quote.relayTipSuiMist, "SUI")}</span>
        <span className="text-muted-foreground">Network gas</span>
        <span className="text-right text-xs text-muted-foreground">shown by your wallet (keep ≥ {formatTokenAmount(quote.gasReserveSuiMist, "SUI", 2)})</span>
        <span className="text-muted-foreground">Your balance</span>
        <span className="text-right tabular-nums">
          {formatTokenAmount(quote.walBalanceMist, "WAL")} · {formatTokenAmount(quote.suiBalanceMist, "SUI")}
        </span>
      </div>
      {fundsMessage ? <p className="mt-2 text-xs text-destructive">{fundsMessage}</p> : null}
      <p className="mt-2 text-[11px] text-muted-foreground">Live prices from the Walrus system object. Updated {formatDateTime(updatedAt)}.</p>
    </div>
  );
}

export function UploadResult({ record, verified }: { record: ArciveFileRecord; verified: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-sm">
        <CheckCircle2 className="h-5 w-5 text-success" />
        <span className="font-medium">{record.name}</span>
        <span className="text-muted-foreground">{formatBytes(record.size)}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Badge variant={record.encryption === "seal" ? "success" : "warning"}>
          {record.encryption === "seal" ? "Encrypted with Seal" : "Public, not encrypted"}
        </Badge>
        <Badge variant={record.network === "mainnet" ? "success" : "warning"}>Sui {record.network}</Badge>
        <Badge variant={verified ? "success" : "warning"}>{verified ? "Stored content verified" : "Verification pending"}</Badge>
      </div>
      {!verified ? (
        <p className="text-xs text-muted-foreground">
          The upload and registration succeeded, but Walrus aggregators had not served the blob back yet. Open the file later to
          verify it.
        </p>
      ) : null}
      <div className="rounded-md border border-border px-3">
        <CopyField label="Morse entry" value={record.morseFileId} href={suiObjectExplorerUrl(record.morseFileId)} />
        <CopyField label="Walrus blob ID" value={record.walrusBlobId} />
        <CopyField label="Walrus blob object" value={record.walrusBlobObjectId} href={suiObjectExplorerUrl(record.walrusBlobObjectId)} />
        <CopyField label="Content SHA-256" value={record.contentDigest} />
        <CopyField label="Transaction" value={record.txDigest} href={record.txDigest ? suiTxExplorerUrl(record.txDigest) : null} />
        <div className="flex items-center justify-between py-2 text-xs">
          <span className="text-muted-foreground">Storage expires</span>
          <span>{record.storageExpiresAtMs ? `About ${formatDateTime(record.storageExpiresAtMs)}` : "Unknown"}{record.storageEndEpoch ? ` (epoch ${record.storageEndEpoch})` : ""}</span>
        </div>
      </div>
    </div>
  );
}
