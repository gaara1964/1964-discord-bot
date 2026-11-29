import { NextRequest, NextResponse } from "next/server";
import { getDb, tickets } from "@1964/database";
import { desc, eq } from "drizzle-orm";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const items = await getDb().select().from(tickets)
    .where(eq(tickets.guildId, guildId)).orderBy(desc(tickets.createdAt)).limit(100);
  return NextResponse.json({ tickets: items });
}
