import { NextResponse } from "next/server";
import { clearDiscordSession } from "@/lib/discord-auth";

export const runtime = "nodejs";

export async function POST() {
  await clearDiscordSession();
  return NextResponse.json({ ok: true });
}
