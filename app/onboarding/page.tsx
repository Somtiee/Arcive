import { Suspense } from "react";

import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

export const metadata = {
  title: "Onboarding",
  description: "Set up your ARCIVE account with your Arc wallet and link your Sui identity.",
};

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className="p-10 text-sm text-muted-foreground">Loading onboarding…</div>}>
      <OnboardingFlow />
    </Suspense>
  );
}
