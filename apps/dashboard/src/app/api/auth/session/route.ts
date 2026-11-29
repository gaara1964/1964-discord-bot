import { NextResponse } from "next/server";
import { getDiscordSession, getManagedGuilds, safeProfile } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getDiscordSession();
  if (!session) return NextResponse.json({ authenticated: false }, { status: 401 });
  try {
    const guilds = await getManagedGuilds(session);
    return NextResponse.json({ authenticated: true, user: safeProfile(session), guildCount: guilds.length });
  } catch {
    return NextResponse.json({ authenticated: true, user: safeProfile(session), guildCount: 0 });
  }
}
