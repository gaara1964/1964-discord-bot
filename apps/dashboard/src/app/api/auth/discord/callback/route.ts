import { NextRequest, NextResponse } from "next/server";
import {
  consumeOAuthState,
  constantTimeEqual,
  exchangeDiscordCode,
  getDiscordSession,
  setDiscordSession
} from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = await consumeOAuthState();
  const baseUrl = (process.env.APP_URL || request.nextUrl.origin).replace(/\/$/, "");

  if (!code || !state || !expectedState || !constantTimeEqual(state, expectedState)) {
    return NextResponse.redirect(new URL("/dashboard?error=oauth_state", baseUrl));
  }

  try {
    const session = await exchangeDiscordCode(code);
    await setDiscordSession(session);
    return NextResponse.redirect(new URL("/dashboard", baseUrl));
  } catch (error) {
    console.error("[oauth] callback failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.redirect(new URL("/dashboard?error=oauth_callback", baseUrl));
  }
}
