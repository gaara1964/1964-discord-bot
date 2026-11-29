import { NextResponse } from "next/server";
import { getDiscordSession, getManagedGuilds, safeProfile } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getDiscordSession();
  if (!session) return NextResponse.json({ error: "Sign in with Discord first." }, { status: 401 });
  try {
    const guilds = await getManagedGuilds(session);
    return NextResponse.json({ user: safeProfile(session), guilds });
  } catch (error) {
    console.error("[guilds] load failed", error);
    return NextResponse.json({ error: "Unable to load your manageable servers." }, { status: 502 });
  }
}
