import { NextResponse } from "next/server";
import { newOAuthState, setOAuthState, getDiscordRedirectUri } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!clientId || !process.env.DISCORD_CLIENT_SECRET || !process.env.SESSION_SECRET) {
    return NextResponse.json({
      error: "Discord OAuth is not configured yet. Add DISCORD_CLIENT_SECRET and SESSION_SECRET to the Vercel project."
    }, { status: 503 });
  }

  const state = newOAuthState();
  await setOAuthState(state);
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", getDiscordRedirectUri());
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify guilds");
  url.searchParams.set("state", state);
  return NextResponse.redirect(url);
}
