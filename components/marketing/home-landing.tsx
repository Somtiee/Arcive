"use client";

import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDashed,
  Clock3,
  Fingerprint,
  Globe2,
  Minus,
  Plus,
  RotateCcw,
  Server,
  Share2,
  ShieldCheck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { ArciveLogomark, ArciveWordmark } from "@/components/brand/Logo";
import { LandingHeader } from "@/components/marketing/landing-header";
import { ProductMockup } from "@/components/marketing/product-mockup";
import { Reveal } from "@/components/marketing/reveal";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
  Copy rules for this page: Mainnet storage is public (Seal on Mainnet is not enabled), so nothing here
  calls Mainnet files private. Private storage is described as a Testnet capability, which is what has
  been verified end to end.
  Figures on the page are product facts (retention window, networks), never usage numbers.
*/

const FACTS = [
  { value: "3", label: "Networks", detail: "Sui, Walrus and Arc, each shown separately" },
  { value: "2", label: "Network profiles", detail: "Hackathon Testnet and Mainnet, never mixed" },
  { value: "0", label: "Passwords", detail: "Your wallet is the account" },
  { value: "1", unit: "tx", label: "To share", detail: "Add any Sui address as a recipient" },
];

const STACK = [
  "Sui gRPC",
  "Sui GraphQL",
  "Walrus aggregator",
  "Walrus upload relay",
  "Morse",
  "Arc EVM",
  "Seal (Testnet)",
  "Wallet Standard",
];

const STEPS: { title: string; body: string; icon: LucideIcon }[] = [
  {
    title: "Connect a wallet",
    body: "Your Sui address is your identity. No email, no password, nothing to reset.",
    icon: Wallet,
  },
  {
    title: "Upload to Walrus",
    body: "Files go through Morse to Walrus and are registered on Sui. On Testnet they can be Seal-encrypted first.",
    icon: Server,
  },
  {
    title: "Share by address",
    body: "Add a Sui address to a private file. Seal key servers release the key only to listed recipients.",
    icon: Share2,
  },
  {
    title: "Verify on-chain",
    body: "Every upload has a Morse entry, Walrus blob ID, content digest and transaction digest you can check.",
    icon: ShieldCheck,
  },
];

const FAQ: { q: string; a: string }[] = [
  {
    q: "Are my files private?",
    a: "On the Hackathon Testnet profile you can choose private: the file is encrypted with Seal in your browser before upload and only recipients you list can decrypt it. On Mainnet, private storage is off until Seal key-server credentials and an end-to-end Mainnet test are in place, so Mainnet uploads are public and the app labels them that way. Files from the old DecenDrive scheme are exposed and should be re-uploaded.",
  },
  {
    q: "What does it cost to use ARCIVE?",
    a: "You pay Walrus storage in WAL and network fees in SUI from your own wallet. ARCIVE shows the live storage price before you upload and does not add its own fee. There are no swaps or custodial balances inside the app.",
  },
  {
    q: "Which networks does ARCIVE run on?",
    a: "Sui holds the Morse file records, Walrus holds the bytes, Seal handles encryption keys on Testnet, and Arc is your account. Each deployment runs one profile, Hackathon Testnet or Mainnet, and the app refuses wallets on the other network.",
  },
  {
    q: "What happens if I lose my wallet?",
    a: "Your wallet is the only key to your drive. A new wallet cannot take over files or shares from an old one, so keep your recovery phrase safe.",
  },
  {
    q: "Can I share with someone who has no wallet?",
    a: "Not for private files: recipients are Sui addresses. A public file can be read by anyone who has its blob ID.",
  },
];

export function HomeLanding() {
  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-foreground">
      <LandingHeader />
      <main>
        <Hero />
        <StackMarquee />
        <Statement />
        <Bento />
        <HowItWorks />
        <Privacy />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}

function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground",
        className,
      )}
    >
      <span className="h-px w-6 bg-primary" />
      {children}
    </span>
  );
}

function Hero() {
  return (
    <section className="relative">
      <div aria-hidden className="arc-mesh pointer-events-none absolute inset-x-0 top-0 h-[720px]" />
      <div
        aria-hidden
        className="pointer-events-none absolute left-1/2 top-[-240px] h-[560px] w-[900px] -translate-x-1/2 rounded-full bg-primary/20 blur-[140px]"
      />

      <div className="relative mx-auto w-full max-w-7xl px-5 pb-24 pt-14 sm:px-8 sm:pt-20 lg:pt-28">
        <div className="arc-enter">
          <Link
            href="#privacy"
            className="group inline-flex items-center gap-2 rounded-full border border-border bg-surface/70 py-1 pl-1 pr-3 text-xs text-muted-foreground backdrop-blur transition-colors hover:border-border-strong hover:text-foreground"
          >
            <span className="rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-primary-foreground">
              Live
            </span>
            Wallet-native storage on Sui and Walrus
            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>

        <div className="arc-enter" style={{ animationDelay: "80ms" }}>
          <h1 className="mt-7 max-w-5xl text-[clamp(2.75rem,8vw,6.25rem)] font-semibold leading-[0.95] tracking-[-0.045em]">
            Storage you own.
            <br />
            <span className="text-violet-accent">Access you can prove.</span>
          </h1>
        </div>

        <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="arc-enter" style={{ animationDelay: "160ms" }}>
            <p className="max-w-xl text-lg leading-relaxed text-muted-foreground sm:text-xl">
              ARCIVE is a drive where your wallet is the account. Store files on Walrus, share them with
              any Sui address, and check every action on-chain.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="xl" className="rounded-full px-8">
                <Link href="/onboarding">
                  Get started <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline" className="rounded-full px-8">
                <Link href="/dashboard">Open dashboard</Link>
              </Button>
            </div>
          </div>

          <div className="arc-enter hidden lg:block" style={{ animationDelay: "240ms" }}>
            <div className="flex flex-col gap-3 border-l border-border pl-6 text-sm text-muted-foreground">
              {["No custodial balances", "Official Sui and Walrus endpoints", "Proof for every action"].map(
                (line) => (
                  <span key={line} className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-primary" /> {line}
                  </span>
                ),
              )}
            </div>
          </div>
        </div>

        <div className="arc-enter mt-16 sm:mt-20" style={{ animationDelay: "200ms" }}>
          <ProductMockup />
        </div>

        <div className="mt-20 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border lg:grid-cols-4">
          {FACTS.map((fact, index) => (
            <Reveal key={fact.label} delay={index * 60} className="bg-background p-5 sm:p-7">
              <div className="flex items-baseline gap-1">
                <span className="text-4xl font-semibold tracking-tight sm:text-5xl">{fact.value}</span>
                {fact.unit ? <span className="text-sm text-primary">{fact.unit}</span> : null}
              </div>
              <div className="mt-3 text-sm font-medium text-foreground">{fact.label}</div>
              <div className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">{fact.detail}</div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

function StackMarquee() {
  const items = [...STACK, ...STACK];
  return (
    <section aria-label="Built on" className="border-y border-border bg-surface-sunken/60 py-6">
      <div className="arc-marquee-mask overflow-hidden">
        <div className="flex w-max animate-marquee items-center gap-12 pr-12">
          {items.map((item, index) => (
            <span
              key={`${item}-${index}`}
              className="flex items-center gap-3 whitespace-nowrap text-sm font-medium text-muted-foreground"
            >
              <span className="h-1.5 w-1.5 rotate-45 bg-primary/70" />
              {item}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Statement() {
  return (
    <section className="mx-auto w-full max-w-7xl px-5 py-28 sm:px-8 sm:py-36">
      <Reveal>
        <Eyebrow>Why ARCIVE</Eyebrow>
      </Reveal>
      <Reveal delay={80}>
        <p className="mt-8 max-w-5xl text-[clamp(1.75rem,4vw,3.25rem)] font-medium leading-[1.15] tracking-[-0.03em] text-muted-foreground/60">
          Most cloud drives rent you space and keep the keys.{" "}
          <span className="text-foreground">ARCIVE turns that around.</span> Your wallet is the account,{" "}
          <span className="text-foreground">Walrus holds the bytes</span>, and{" "}
          <span className="text-foreground">Sui keeps the record</span> of who can open what.
        </p>
      </Reveal>
    </section>
  );
}

function Bento() {
  return (
    <section id="product" className="mx-auto w-full max-w-7xl scroll-mt-20 px-5 pb-28 sm:px-8 sm:pb-36">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <Reveal>
          <Eyebrow>Product</Eyebrow>
          <h2 className="mt-5 max-w-2xl text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            A full drive, with the receipts.
          </h2>
        </Reveal>
        <Reveal delay={80}>
          <p className="max-w-sm text-muted-foreground">
            Folders, previews, sharing, renewals and trash. The everyday parts of a drive, each one backed by a
            transaction you can check.
          </p>
        </Reveal>
      </div>

      <div className="mt-14 grid gap-4 md:grid-cols-6">
        <Reveal className="md:col-span-4">
          <div className="relative h-full overflow-hidden rounded-3xl bg-primary p-7 text-primary-foreground sm:p-9">
            <div
              aria-hidden
              className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full border border-white/15"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute -right-10 -top-10 h-44 w-44 rounded-full border border-white/20"
            />
            <Share2 className="h-6 w-6" />
            <h3 className="mt-6 text-2xl font-semibold tracking-tight sm:text-3xl">Share by wallet address</h3>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-primary-foreground/80 sm:text-base">
              Add a Sui address to a private file and approve one transaction. Seal releases the key only to listed
              recipients, and you can remove them again (it cannot recall copies they already downloaded).
            </p>
            <div className="mt-8 max-w-md rounded-2xl bg-white/10 p-4 backdrop-blur-sm ring-1 ring-white/15">
              <div className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="truncate font-medium">Launch keynote.key</div>
                  <div className="truncate font-mono text-xs text-primary-foreground/70">to 0x8f2c…a91e</div>
                </div>
                <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[hsl(243_70%_45%)]">
                  Recipient added
                </span>
              </div>
            </div>
          </div>
        </Reveal>

        <Reveal delay={60} className="md:col-span-2">
          <BentoCard icon={Clock3} title="Storage rent you control">
            Walrus storage runs in epochs. See live prices and the expiry date, and extend a file before it lapses.
            <div className="mt-6 space-y-2">
              {[78, 52, 20].map((width, index) => (
                <div key={width} className="flex items-center gap-3 text-[11px] text-muted-foreground">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full", index === 2 ? "bg-warning" : "bg-primary")}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                  <span className="w-14 text-right font-mono">{index === 2 ? "renew" : "ok"}</span>
                </div>
              ))}
            </div>
          </BentoCard>
        </Reveal>

        <Reveal delay={60} className="md:col-span-2">
          <BentoCard icon={ShieldCheck} title="Proof for every action">
            Uploads, shares and renewals each map to a Sui transaction digest, and downloads are checked against their digest.
            <div className="mt-6 space-y-1.5 font-mono text-[11px]">
              {["register_blob", "new_recipient_file", "extend_blob"].map((fn) => (
                <div
                  key={fn}
                  className="flex items-center justify-between rounded-md border border-border bg-background px-2.5 py-1.5"
                >
                  <span className="truncate text-muted-foreground">{fn}</span>
                  <ArrowUpRight className="h-3 w-3 shrink-0 text-primary" />
                </div>
              ))}
            </div>
          </BentoCard>
        </Reveal>

        <Reveal delay={120} className="md:col-span-2">
          <BentoCard icon={Globe2} title="Network aware">
            Sui, Walrus and Arc are tracked on their own. A Mainnet action is never shown as if it happened on Testnet.
            <div className="mt-6 flex flex-wrap gap-2">
              {["Sui", "Walrus", "Arc"].map((chain) => (
                <span
                  key={chain}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] text-muted-foreground"
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-success" /> {chain}
                </span>
              ))}
            </div>
          </BentoCard>
        </Reveal>

        <Reveal delay={180} className="md:col-span-2">
          <BentoCard icon={RotateCcw} title="Trash with recovery">
            Trash hides files without deleting them. Restore them, or delete the Morse entry and Walrus blob for good.
          </BentoCard>
        </Reveal>

        <Reveal className="md:col-span-3">
          <BentoCard icon={Fingerprint} title="Your wallet is the login">
            Connect any Sui wallet that supports the Wallet Standard. There is no account to create and no password to
            leak.
          </BentoCard>
        </Reveal>

        <Reveal delay={60} className="md:col-span-3">
          <BentoCard icon={Server} title="Open infrastructure">
            Reads and writes go through official Sui gRPC and GraphQL endpoints and the Walrus aggregator and upload
            relay. No private gateway sits in the middle.
          </BentoCard>
        </Reveal>
      </div>
    </section>
  );
}

function BentoCard({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="group h-full rounded-3xl border border-border bg-surface p-7 transition-colors hover:border-border-strong">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-background text-primary transition-colors group-hover:border-primary/40">
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-6 text-lg font-semibold tracking-tight">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 border-y border-border bg-surface-sunken/50">
      <div className="mx-auto w-full max-w-7xl px-5 py-28 sm:px-8 sm:py-36">
        <Reveal>
          <Eyebrow>How it works</Eyebrow>
          <h2 className="mt-5 max-w-2xl text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            From wallet to verified file in four steps.
          </h2>
        </Reveal>

        <ol className="mt-16 grid gap-px overflow-hidden rounded-3xl border border-border bg-border md:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <Reveal as="li" key={step.title} delay={index * 80} className="relative bg-background p-7 sm:p-8">
                <span
                  aria-hidden
                  className="block text-7xl font-semibold leading-none tracking-tighter text-foreground/[0.07]"
                >
                  0{index + 1}
                </span>
                <span className="mt-8 flex h-10 w-10 items-center justify-center rounded-full bg-primary/12 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 text-lg font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
              </Reveal>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section id="privacy" className="mx-auto w-full max-w-7xl scroll-mt-20 px-5 py-28 sm:px-8 sm:py-36">
      <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <Reveal>
          <Eyebrow>Privacy, stated plainly</Eyebrow>
          <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            We tell you what is public.
          </h2>
          <p className="mt-6 max-w-md text-muted-foreground">
            Private storage needs working encryption and access control, verified end to end. ARCIVE only offers it
            where that is true, and labels everything else as public, in the app and here.
          </p>
        </Reveal>

        <div className="grid gap-4">
          <Reveal>
            <StatusCard
              status="Live today"
              tone="live"
              title="Public storage on Walrus Mainnet"
              body="Files go through Morse to Walrus Mainnet. Anyone with a blob ID can fetch them, and the app says so before every upload."
            />
          </Reveal>
          <Reveal delay={80}>
            <StatusCard
              status="Testnet"
              tone="next"
              title="Private files with Seal"
              body="On Testnet, files are Seal-encrypted before upload and only listed recipients can decrypt them; this was tested end to end, including refusing other wallets. On Mainnet it stays off until commercial key-server credentials and a Mainnet end-to-end test are in place."
            />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function StatusCard({
  status,
  tone,
  title,
  body,
}: {
  status: string;
  tone: "live" | "next";
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-3xl border border-border bg-surface p-7">
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider",
          tone === "live" ? "bg-success/12 text-success" : "bg-primary/12 text-primary",
        )}
      >
        {tone === "live" ? (
          <span className="h-1.5 w-1.5 rounded-full bg-success arc-pulse" />
        ) : (
          <CircleDashed className="h-3 w-3" />
        )}
        {status}
      </span>
      <h3 className="mt-5 text-xl font-semibold tracking-tight">{title}</h3>
      <p className="mt-2 leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );
}

function Faq() {
  const [open, setOpen] = React.useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-20 border-t border-border">
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 py-28 sm:px-8 sm:py-36 lg:grid-cols-[0.8fr_1.2fr]">
        <Reveal>
          <Eyebrow>FAQ</Eyebrow>
          <h2 className="mt-5 text-[clamp(2rem,4.5vw,3.5rem)] font-semibold leading-[1.02] tracking-[-0.035em]">
            Good questions to ask first.
          </h2>
        </Reveal>

        <Reveal delay={80}>
          <ul className="divide-y divide-border border-y border-border">
            {FAQ.map((item, index) => {
              const isOpen = open === index;
              return (
                <li key={item.q}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpen(isOpen ? null : index)}
                    className="flex w-full items-center justify-between gap-6 py-6 text-left text-base font-medium text-foreground sm:text-lg"
                  >
                    <span>{item.q}</span>
                    <span
                      className={cn(
                        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border transition-colors",
                        isOpen && "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {isOpen ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    </span>
                  </button>
                  <div
                    className={cn(
                      "grid transition-[grid-template-rows] duration-300 ease-arc-out",
                      isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <div className="overflow-hidden">
                      <p className="max-w-2xl pb-6 leading-relaxed text-muted-foreground">{item.a}</p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="mx-auto w-full max-w-7xl px-5 pb-24 sm:px-8">
      <Reveal>
        <div className="relative overflow-hidden rounded-[2rem] border border-border bg-surface px-6 py-20 text-center sm:px-12 sm:py-28">
          <div aria-hidden className="arc-mesh pointer-events-none absolute inset-0" />
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-0 h-80 w-[700px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/25 blur-[120px]"
          />
          <div className="relative">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-border-strong bg-background shadow-glow">
              <ArciveLogomark size={34} />
            </div>
            <h2 className="mx-auto mt-8 max-w-3xl text-[clamp(2.25rem,5vw,4rem)] font-semibold leading-[1] tracking-[-0.04em]">
              Start your archive.
            </h2>
            <p className="mx-auto mt-5 max-w-md text-muted-foreground">
              Connect a Sui wallet and upload your first file.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="xl" className="rounded-full px-8">
                <Link href="/onboarding">
                  Get started <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button asChild size="xl" variant="outline" className="rounded-full px-8">
                <a href="#faq">Read the FAQ</a>
              </Button>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  const columns = [
    {
      title: "Product",
      links: [
        { label: "Features", href: "#product" },
        { label: "How it works", href: "#how" },
        { label: "Privacy", href: "#privacy" },
        { label: "FAQ", href: "#faq" },
      ],
    },
    {
      title: "App",
      links: [
        { label: "Launch app", href: "/dashboard" },
        { label: "My Drive", href: "/dashboard" },
        { label: "Verification", href: "/dashboard" },
      ],
    },
  ];
  return (
    <footer className="border-t border-border">
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <ArciveWordmark size={24} />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
            Wallet-native storage with on-chain sharing and proof for every action.
          </p>
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">{column.title}</div>
            <ul className="mt-4 space-y-3 text-sm">
              {column.links.map((link) => (
                <li key={link.label}>
                  <Link href={link.href} className="text-foreground/80 transition-colors hover:text-foreground">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Built on</div>
          <ul className="mt-4 space-y-3 text-sm text-foreground/80">
            <li>Sui</li>
            <li>Walrus</li>
            <li>Arc</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-3 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <span>© {new Date().getFullYear()} ARCIVE</span>
          <span>Mainnet storage is public. Private Seal storage is available on Testnet only.</span>
        </div>
      </div>
    </footer>
  );
}
