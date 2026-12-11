import { NextResponse } from "next/server";

import { MissingServerEnvError, getTreasuryAddress } from "@/lib/config/server-env";

export async function GET() {
  try {
    return NextResponse.json({ treasuryAddress: getTreasuryAddress() });
  } catch (error) {
    if (error instanceof MissingServerEnvError) {
      return NextResponse.json({ error: "Treasury address is not configured." }, { status: 503 });
    }
    throw error;
  }
}
