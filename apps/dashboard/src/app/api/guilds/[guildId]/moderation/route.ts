import { NextRequest, NextResponse } from "next/server";
import { getDb, moderationCases } from "@1964/database";
import { desc, eq } from "drizzle-orm";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const cases = await getDb().select().from(moderationCases)
    .where(eq(moderationCases.guildId, guildId))
    .orderBy(desc(moderationCases.createdAt)).limit(50);
  return NextResponse.json({ cases });
}
