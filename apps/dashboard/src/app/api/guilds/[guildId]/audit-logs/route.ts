import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, auditLogs } from "@1964/database";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string }> };

export async function GET(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const limitParam = Number(request.nextUrl.searchParams.get("limit") || "50");
  const limit = Number.isInteger(limitParam) ? Math.max(1, Math.min(100, limitParam)) : 50;
  const logs = await getDb().select().from(auditLogs)
    .where(eq(auditLogs.guildId, guildId))
    .orderBy(desc(auditLogs.createdAt))
    .limit(limit);
  return NextResponse.json({ logs });
}
