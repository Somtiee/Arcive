"use client";

import { ConnectModal, useCurrentAccount } from "@mysten/dapp-kit";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronLeft,
  Fingerprint,
  Globe2,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useAccount, useChainId } from "wagmi";

import { ArciveWordmark } from "@/components/brand/Logo";
import { EditProfileDialog } from "@/components/account/edit-profile-dialog";
import { ArcConnectDialog, ArcNetworkNotice } from "@/components/wallet/arc-connect-dialog";
import { SuiLinkButton } from "@/components/wallet/sui-link-button";
import { Button } from "@/components/ui/button";
import { ARC_SUPPORTED_CHAIN_IDS, getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";
import { identiconDataUri } from "@/lib/profile/identicon";
import { useProfileStore } from "@/lib/profile/store";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { cn, shortenAddress } from "@/lib/utils";

type StepId = "welcome" | "arc" | "profile" | "sui" | "done";
const STEP_ORDER: StepId[] = ["welcome", "arc", "profile", "sui", "done"];
const STEP_TITLES: Record<StepId, string> = {
  welcome: "Welcome",
  arc: "Connect Arc",
  profile: "Your profile",
  sui: "Link Sui",
  done: "Ready",
};

function stepFromParam(raw: string | null): StepId {
  if (!raw) return "welcome";
  if ((STEP_ORDER as string[]).includes(raw)) return raw as StepId;
  return "welcome";
}

export function OnboardingFlow() {
  const router = useRouter();
  const search = useSearchParams();
  const network = getNetworkConfig();
  const [step, setStep] = useState<StepId>(stepFromParam(search.get("step")));

  const { address: arcAddress, status: arcStatus } = useAccount();
  const arcChainId = useChainId();
  const expected = getConfiguredArcChain();
  const sui = useCurrentAccount();
  const profile = useActiveProfile();
  const completeOnboarding = useProfileStore((s) => s.completeOnboarding);

  const [connectOpen, setConnectOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const arcReady =
    arcStatus === "connected" && !!arcAddress && arcChainId === expected.id;
  const profileReady = !!profile?.displayName?.trim();
  const suiReady = !!profile?.linkedSui?.verified;

  const canAdvance = useMemo(() => {
    switch (step) {
      case "welcome":
        return true;
      case "arc":
        return arcReady;
      case "profile":
        return profileReady;
      case "sui":
        return true; // linking is optional
      case "done":
        return true;
    }
  }, [step, arcReady, profileReady]);

  useEffect(() => {
    const params = new URLSearchParams(search.toString());
    params.set("step", step);
    router.replace(`/onboarding?${params.toString()}`, { scroll: false });
  }, [step, router, search]);

  function next() {
    const index = STEP_ORDER.indexOf(step);
    if (index < STEP_ORDER.length - 1) {
      setStep(STEP_ORDER[index + 1]!);
    }
  }
  function prev() {
    const index = STEP_ORDER.indexOf(step);
    if (index > 0) setStep(STEP_ORDER[index - 1]!);
  }

  function finish() {
    completeOnboarding();
    router.push("/dashboard");
  }

  const stepIndex = STEP_ORDER.indexOf(step);

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <div aria-hidden className="arc-mesh pointer-events-none absolute inset-x-0 top-0 h-[520px]" />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[-240px] h-[420px] w-[700px] -translate-x-1/2 rounded-full bg-primary/15 blur-[140px]"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <Link href="/" aria-label="ARCIVE home" className="flex items-center gap-2">
          <ArciveWordmark size={26} />
        </Link>
        <Link href="/dashboard" className="inline-flex min-h-9 items-center px-2 text-xs text-muted-foreground hover:text-foreground">
          Skip for now
        </Link>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-3xl px-5 pb-20 pt-6 sm:px-8">
        <StepIndicator step={step} />

        <div className="mt-10 rounded-3xl border border-border bg-surface/80 p-6 shadow-sm backdrop-blur sm:p-10">
          {step === "welcome" ? <WelcomeStep network={network.label} /> : null}
          {step === "arc" ? (
            <ArcStep
              onConnect={() => setConnectOpen(true)}
              ready={arcReady}
              arcAddress={arcAddress}
              arcChainId={arcChainId}
              expectedName={expected.name}
            />
          ) : null}
          {step === "profile" ? (
            <ProfileStep onEdit={() => setEditOpen(true)} />
          ) : null}
          {step === "sui" ? <SuiStep /> : null}
          {step === "done" ? <DoneStep /> : null}
        </div>

        <div className="mt-8 flex items-center justify-between">
          <Button
            type="button"
            variant="ghost"
            onClick={prev}
            disabled={stepIndex === 0}
            className="text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="h-4 w-4" /> Back
          </Button>
          {step === "done" ? (
            <Button type="button" onClick={finish}>
              Go to dashboard <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button type="button" onClick={next} disabled={!canAdvance}>
              Continue <ArrowRight className="h-4 w-4" />
            </Button>
          )}
        </div>
      </main>

      <ArcConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
      <EditProfileDialog key={editOpen ? "open" : "closed"} open={editOpen} onOpenChange={setEditOpen} />
    </div>
  );
}

function StepIndicator({ step }: { step: StepId }) {
  const activeIndex = STEP_ORDER.indexOf(step);
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      {STEP_ORDER.map((id, index) => {
        const done = index < activeIndex;
        const active = index === activeIndex;
        return (
          <li key={id} className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex h-6 w-6 items-center justify-center rounded-full border text-[11px] font-semibold",
                done
                  ? "border-success/40 bg-success/15 text-success"
                  : active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground",
              )}
            >
              {done ? <Check className="h-3 w-3" /> : index + 1}
            </span>
            <span className={cn("hidden sm:inline", active && "font-medium text-foreground")}>
              {STEP_TITLES[id]}
            </span>
            {index < STEP_ORDER.length - 1 ? (
              <span className="hidden h-px w-6 bg-border sm:block" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function WelcomeStep({ network }: { network: string }) {
  return (
    <div>
      <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
        <Sparkles className="h-3 w-3" /> Welcome to ARCIVE
      </span>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">
        Wallet-native storage you own.
      </h1>
      <p className="mt-4 max-w-xl text-muted-foreground">
        Your Arc EVM wallet is your ARCIVE account. Your Sui wallet, linked later, authorises
        storage on Walrus and encryption through Seal. We never ask for an email, a password, or a
        seed phrase.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        <WelcomeBullet
          icon={<Fingerprint className="h-4 w-4" />}
          title="Arc is your identity"
          body="Your Arc address signs you in. No custodial account, no identity server."
        />
        <WelcomeBullet
          icon={<ShieldCheck className="h-4 w-4" />}
          title="Sui authorises storage"
          body="Your Sui wallet signs the Walrus, Seal and Morse operations that move your data."
        />
        <WelcomeBullet
          icon={<Globe2 className="h-4 w-4" />}
          title={network}
          body="Mainnet and Testnet are tracked separately, and we never mix them silently."
        />
        <WelcomeBullet
          icon={<Wallet className="h-4 w-4" />}
          title="You keep the keys"
          body="Signatures stay in your wallet. ARCIVE never fakes signatures or auto-signs."
        />
      </ul>
    </div>
  );
}

function WelcomeBullet({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <li className="rounded-2xl border border-border bg-background p-4">
      <span className="flex h-8 w-8 items-center justify-center rounded-md bg-primary/10 text-primary">
        {icon}
      </span>
      <div className="mt-3 text-sm font-medium text-foreground">{title}</div>
      <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{body}</div>
    </li>
  );
}

function ArcStep({
  onConnect,
  ready,
  arcAddress,
  arcChainId,
  expectedName,
}: {
  onConnect: () => void;
  ready: boolean;
  arcAddress: `0x${string}` | undefined;
  arcChainId: number;
  expectedName: string;
}) {
  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Connect your Arc wallet</h2>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Use any EVM wallet that supports EIP-1193: MetaMask, Rabby, or another injected provider.
        ARCIVE is configured for <span className="font-medium text-foreground">{expectedName}</span>.
      </p>

      <div className="mt-6 rounded-2xl border border-border bg-background p-5">
        {arcAddress ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Connected address
              </div>
              <div className="mt-1 break-all font-mono text-sm">{arcAddress}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Chain {arcChainId}
                {ready ? " · matches ARCIVE" : " · does not match ARCIVE"}
              </div>
            </div>
            <Button type="button" variant="outline" onClick={onConnect}>
              <Wallet className="h-4 w-4" /> Change wallet
            </Button>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <div className="text-sm text-muted-foreground">
              No Arc wallet connected yet.
            </div>
            <Button type="button" onClick={onConnect}>
              <Wallet className="h-4 w-4" /> Connect Arc wallet
            </Button>
          </div>
        )}
        <div className="mt-4">
          <ArcNetworkNotice />
        </div>
      </div>

      {!arcAddress ? (
        <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 text-warning" />
          If no EVM wallet is installed, install MetaMask or Rabby, then reload this page.
        </p>
      ) : null}
    </div>
  );
}

function ProfileStep({ onEdit }: { onEdit: () => void }) {
  const profile = useActiveProfile();
  if (!profile) {
    return (
      <div className="text-sm text-muted-foreground">
        Connect your Arc wallet first to create a profile.
      </div>
    );
  }

  const avatar = profile.avatar || identiconDataUri(profile.arcAddress, 96);
  const displayName = profile.displayName?.trim() || shortenAddress(profile.arcAddress);

  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Create your ARCIVE profile</h2>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Pick a display name and an avatar. Both are stored locally against your Arc address. We
        don&apos;t post them to a server or claim a server-authenticated identity.
      </p>

      <div className="mt-6 flex flex-col items-start gap-6 rounded-2xl border border-border bg-background p-6 sm:flex-row sm:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={avatar} alt="" className="h-20 w-20 rounded-full border border-border" />
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Preview</div>
          <div className="mt-1 text-lg font-semibold text-foreground">{displayName}</div>
          <div className="mt-1 break-all font-mono text-xs text-muted-foreground">
            {profile.arcCaip10}
          </div>
        </div>
        <Button type="button" onClick={onEdit}>
          Edit profile
        </Button>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        A generated identicon is used as the default avatar. Upload a custom image whenever you
        like.
      </p>
    </div>
  );
}

function SuiStep() {
  const profile = useActiveProfile();
  const sui = useCurrentAccount();
  const suiTier = getNetworkConfig().sui.tier;
  const linked = profile?.linkedSui;
  const mismatch = linked && sui && linked.address !== sui.address;

  return (
    <div>
      <h2 className="text-2xl font-semibold tracking-tight">Link your Sui wallet</h2>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Your Arc wallet powers your ARCIVE account and payments. Your Sui wallet authorises
        storage, Morse operations, Walrus registration and Seal encryption and decryption. The two
        remain separate identities.
      </p>

      <div className="mt-6 flex flex-col gap-4 rounded-2xl border border-border bg-background p-5">
        {!sui ? (
          <div>
            <div className="text-sm text-muted-foreground">
              No Sui wallet connected yet. Connect any Sui wallet (Slush, Suiet, Nightly or
              another Wallet Standard wallet) on {suiTier}.
            </div>
            <div className="mt-2 text-sm text-muted-foreground">
              <strong className="text-foreground">No Sui wallet?</strong> Choose <strong className="text-foreground">ARCIVE Key</strong>:
              your Arc wallet signs one message and ARCIVE creates a Sui key for you, in this browser. Only sign it on
              ARCIVE, and keep small amounts on it. You can export it later in Settings.
            </div>
            <div className="mt-3">
              <ConnectModal
                trigger={
                  <Button type="button" variant="outline">
                    <Wallet className="h-4 w-4" /> Connect Sui wallet
                  </Button>
                }
              />
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Sui wallet
              </div>
              <div className="mt-1 break-all font-mono text-sm">{sui.address}</div>
              <div className="mt-1 text-xs text-muted-foreground capitalize">
                Expected network: Sui {suiTier}
              </div>
            </div>
            {mismatch ? (
              <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                A different Sui address is linked to this profile ({shortenAddress(linked!.address)}).
                Verify and link to replace it.
              </div>
            ) : null}
            <SuiLinkButton />
          </div>
        )}
      </div>

      <div className="mt-4 rounded-md border border-border bg-background/60 p-3 text-xs text-muted-foreground">
        You can finish onboarding without linking Sui and come back to this step later from the
        account menu. Walrus and Seal operations require the linked Sui identity to be verified.
      </div>
    </div>
  );
}

function DoneStep() {
  const profile = useActiveProfile();
  if (!profile) return null;
  const sui = profile.linkedSui;
  const avatar = profile.avatar || identiconDataUri(profile.arcAddress);
  return (
    <div>
      <span className="inline-flex items-center gap-2 rounded-full bg-success/15 px-3 py-1 text-xs font-medium text-success">
        <Check className="h-3 w-3" /> Onboarding complete
      </span>
      <h2 className="mt-6 text-2xl font-semibold tracking-tight">You&apos;re ready to use ARCIVE.</h2>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Two identities, one account. Here&apos;s what&apos;s available right now.
      </p>

      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <SummaryCard
          title="Arc identity"
          address={profile.arcAddress}
          detail={`Chain ${profile.arcChainId} · ${profile.arcCaip10}`}
          avatar={avatar}
          verified
        />
        <SummaryCard
          title="Sui identity"
          address={sui?.address ?? ""}
          detail={
            sui
              ? sui.verified
                ? `Linked and verified · Sui ${sui.tier}`
                : `Address only, not verified · Sui ${sui.tier}`
              : "Not linked. Storage actions are blocked until you link."
          }
          avatar={null}
          verified={!!sui?.verified}
        />
      </div>

      <div className="mt-8 grid gap-3 rounded-2xl border border-border bg-background p-5">
        <div className="text-sm font-medium">Unlocked</div>
        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <Ability enabled label="Browse and share on-chain file records" />
          <Ability enabled={!!sui?.verified} label="Upload to Walrus" />
          <Ability enabled={!!sui?.verified} label="Share by Sui address" />
          <Ability enabled label="On-chain proof for every action" />
        </ul>
      </div>
    </div>
  );
}

function SummaryCard({
  title,
  address,
  detail,
  avatar,
  verified,
}: {
  title: string;
  address: string;
  detail: string;
  avatar: string | null;
  verified: boolean;
}) {
  return (
    <div className="rounded-2xl border border-border bg-background p-4">
      <div className="flex items-center justify-between">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {title}
        </div>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
            verified ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
          )}
        >
          {verified ? "Ready" : "Optional"}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-3">
        {avatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatar} alt="" className="h-10 w-10 rounded-full border border-border" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground">
            <Wallet className="h-4 w-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="break-all font-mono text-xs text-foreground">
            {address || "Not connected"}
          </div>
          <div className="mt-1 break-all text-xs text-muted-foreground">{detail}</div>
        </div>
      </div>
    </div>
  );
}

function Ability({ enabled, label }: { enabled: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2">
      <span
        className={cn(
          "inline-flex h-4 w-4 items-center justify-center rounded-full",
          enabled ? "bg-success/15 text-success" : "bg-muted text-muted-foreground",
        )}
      >
        {enabled ? <Check className="h-3 w-3" /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      </span>
      <span className={enabled ? "text-foreground" : ""}>{label}</span>
    </li>
  );
}
