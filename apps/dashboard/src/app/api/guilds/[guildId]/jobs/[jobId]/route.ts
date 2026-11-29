import { NextRequest, NextResponse } from "next/server";
import { getDb, jobs } from "@1964/database";
import { and, eq, sql } from "drizzle-orm";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type RouteContext = { params: Promise<{ guildId: string; jobId: string }> };

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId, jobId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  const [job] = await getDb().select({
    id: jobs.id,
    queue: jobs.queue,
    status: jobs.status,
    lastError: jobs.lastError,
    createdAt: jobs.createdAt,
    updatedAt: jobs.updatedAt
  }).from(jobs).where(and(
    eq(jobs.id, jobId),
    sql`${jobs.payload}->>'guildId' = ${guildId}`
  )).limit(1);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  return NextResponse.json({ job });
}
