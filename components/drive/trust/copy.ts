/*
  In-app trust copy. Kept honest on purpose: Walrus Mainnet blobs are public and the current
  encryption key material is recorded on-chain (docs/SECURITY-FINDINGS.md), so nothing here
  promises that stored files are private.
*/

export const TRUST_PILLARS = [
  {
    id: "keys",
    title: "Your wallet is the account",
    description: "Every upload, share and revocation is signed by your own Sui wallet.",
  },
  {
    id: "rules",
    title: "Rules on-chain",
    description: "Share invitations and file access rules are recorded on Sui.",
  },
  {
    id: "host",
    title: "Public until Seal is live",
    description: "Treat stored files as public. Private sharing arrives once Seal is configured and verified.",
  },
] as const;

export type DriveTrustView = "my-drive" | "trash" | "storage-rent" | "shared" | "received" | "upload";

export const VIEW_TRUST_COPY: Record<DriveTrustView, { headline: string; detail: string }> = {
  "my-drive": {
    headline: "Stored on Walrus, recorded on Sui",
    detail:
      "Uploads go to Walrus and are registered on Sui. Treat them as public for now. Filenames and trash state live on-chain, and you can renew storage from the Storage rent tab.",
  },
  "storage-rent": {
    headline: "Renew Walrus storage rent on your schedule",
    detail:
      "No wallet popups on connect. Review expired files here, select what to restore, and renew them in one transaction.",
  },
  trash: {
    headline: "Trash is on-chain and keeps items for 30 days",
    detail:
      "Deleting moves files to Trash on Sui. After 30 days they are removed automatically. Delete permanently destroys deletable Walrus blobs on-chain.",
  },
  shared: {
    headline: "Outgoing shares are on-chain invitations",
    detail:
      "Recipients accept with their own wallet. You can revoke or restore each invitation separately.",
  },
  received: {
    headline: "Incoming shares wait for your answer",
    detail: "Preview what was sent to you, then accept or decline. Accepting records the invitation on Sui.",
  },
  upload: {
    headline: "Upload to Walrus, register on Sui",
    detail:
      "Each upload is stored on Walrus and registered with a Sui transaction you can verify. Files on Walrus Mainnet are public, so avoid uploading sensitive data.",
  },
};
