import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@1964/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const checkedAt = new Date().toISOString();
  try {
    await getDb().execute(sql`select 1`);
    return NextResponse.json({status:"ok",service:"1964-dashboard",database:"connected",checkedAt});
  } catch (error) {
    console.error("[health] database check failed",error);
    return NextResponse.json({status:"degraded",service:"1964-dashboard",database:"unavailable",checkedAt},{status:503});
  }
}
