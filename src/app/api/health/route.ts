import { NextResponse } from "next/server";
import { providerStatus } from "@/lib/ai/providers";

export const dynamic = "force-dynamic";

export function GET() {
  // Reports which mode is active — never the key itself.
  return NextResponse.json(providerStatus());
}
