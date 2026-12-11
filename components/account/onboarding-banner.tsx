"use client";

import { ArrowRight, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useAccount } from "wagmi";

import { useActiveProfile } from "@/lib/profile/use-profile";

/**
 * Compact banner shown inside the dashboard when the user is connected on Arc but has not yet
 * finished onboarding (notably: hasn't linked their Sui wallet). Clean, dismissible, and routes
 * the user back to the appropriate onboarding step.
 */
export function OnboardingBanner() {
  const { status } = useAccount();
  const profile = useActiveProfile();
  const [dismissed, setDismissed] = useState(false);

  if (status !== "connected" || !profile) return null;
  if (profile.onboardingCompleted && profile.linkedSui?.verified) return null;
  if (dismissed) return null;

  const needsLink = !profile.linkedSui?.verified;
  const step = needsLink ? "sui" : "done";

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Sparkles className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-medium text-foreground">
            {needsLink ? "Link your Sui wallet to unlock storage" : "Finish setting up ARCIVE"}
          </div>
          <div className="mt-1 text-xs text-muted-foreground">
            {needsLink
              ? "Walrus uploads and Seal encryption need a verified Sui identity linked to your Arc profile."
              : "Return to the onboarding flow to review your account and complete setup."}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <Link
          href={`/onboarding?step=${step}`}
          className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          {needsLink ? "Link Sui wallet" : "Finish onboarding"} <ArrowRight className="h-3 w-3" />
        </Link>
        <button
          type="button"
          aria-label="Dismiss"
          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
          onClick={() => setDismissed(true)}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
