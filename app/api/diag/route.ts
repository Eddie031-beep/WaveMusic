// Playback diagnostics from phones: which audio formats the device plays and why a play() failed.
// Written to the server log only (wavemusic.log), never sent anywhere else.
import { NextResponse, type NextRequest } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = JSON.stringify(await req.json()).slice(0, 2000);
    console.log(`[diag] ${new Date().toISOString()} ${body}`);
  } catch {
    /* ignore malformed reports */
  }
  return new NextResponse(null, { status: 204 });
}
