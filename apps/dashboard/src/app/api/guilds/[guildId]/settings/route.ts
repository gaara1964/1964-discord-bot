import { NextRequest, NextResponse } from "next/server";
import { getDb, guildSettings } from "@1964/database";
import { eq } from "drizzle-orm";
import { checkGuildAccess } from "@/lib/discord-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ guildId: string }> };
const booleanFields = ["xpEnabled", "economyEnabled", "automodEnabled", "ticketsEnabled", "aiEnabled"] as const;
const channelFields = ["welcomeChannelId", "goodbyeChannelId", "logChannelId"] as const;

export async function GET(_request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });
  return NextResponse.json({ guild: access.guild, settings: access.config });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { guildId } = await context.params;
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.nextUrl.host) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const access = await checkGuildAccess(guildId);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  let body: Record<string, unknown>;
  try {
    body = await request.json() as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  for (const field of booleanFields) {
    if (field in body) {
      if (typeof body[field] !== "boolean") return NextResponse.json({ error: `${field} must be a boolean.` }, { status: 400 });
      updates[field] = body[field];
    }
  }
  for (const field of channelFields) {
    if (field in body) {
      const value = body[field];
      if (value !== null && (typeof value !== "string" || (value && !/^\d{15,22}$/.test(value)))) {
        return NextResponse.json({ error: `${field} must be a Discord channel ID or blank.` }, { status: 400 });
      }
      updates[field] = value || null;
    }
  }

  if ("prefix" in body) {
    if (typeof body.prefix !== "string" || !/^[!#$%&*+?.~_-]{1,3}$/.test(body.prefix)) {
      return NextResponse.json({ error: "Prefix must be 1–3 supported punctuation characters." }, { status: 400 });
    }
    updates.prefix = body.prefix;
  }

  if ("settings" in body) {
    if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
      return NextResponse.json({ error: "settings must be an object." }, { status: 400 });
    }
    const incoming = body.settings as Record<string, unknown>;
    const safe: Record<string, unknown> = { ...(access.config.settings as Record<string, unknown> ?? {}) };
    if ("blockedTerms" in incoming) {
      if (!Array.isArray(incoming.blockedTerms) || incoming.blockedTerms.length > 100 ||
          incoming.blockedTerms.some(term => typeof term !== "string" || term.length > 80)) {
        return NextResponse.json({ error: "blockedTerms must be an array of up to 100 words, each no longer than 80 characters." }, { status: 400 });
      }
      safe.blockedTerms = incoming.blockedTerms.map(term => (term as string).trim()).filter(Boolean);
    }
    for (const field of ["xpPerMessage", "ticketSupportRoleId", "ticketCategoryId", "ticketPanelChannelId", "suggestionChannelId"]) {
      if (field in incoming) {
        const value = incoming[field];
        if (field === "xpPerMessage") {
          if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 50) {
            return NextResponse.json({ error: "xpPerMessage must be an integer from 1 to 50." }, { status: 400 });
          }
        } else if (value !== null && value !== "" && (typeof value !== "string" || !/^\d{15,22}$/.test(value))) {
          return NextResponse.json({ error: `${field} must be a Discord ID or blank.` }, { status: 400 });
        }
        safe[field] = value || null;
      }
    }
    if ("autoRoleIds" in incoming) {
      if (!Array.isArray(incoming.autoRoleIds) || incoming.autoRoleIds.length > 20 ||
          incoming.autoRoleIds.some(id => typeof id !== "string" || !/^[0-9]{15,22}$/.test(id))) {
        return NextResponse.json({ error: "autoRoleIds must contain up to 20 valid Discord role IDs." }, { status: 400 });
      }
      safe.autoRoleIds = [...new Set(incoming.autoRoleIds as string[])];
    }
    for (const field of ["welcomeMessage", "goodbyeMessage", "rulesText"]) {
      if (field in incoming) {
        const value = incoming[field];
        const max = field === "rulesText" ? 4000 : 1800;
        if (typeof value !== "string" || value.length > max) {
          return NextResponse.json({ error: `${field} must be text no longer than ${max} characters.` }, { status: 400 });
        }
        safe[field] = value;
      }
    }
    updates.settings = safe;
  }

  if (Object.keys(updates).length === 1) {
    return NextResponse.json({ error: "No supported setting was provided." }, { status: 400 });
  }

  await getDb().insert(guildSettings).values({ guildId, ...updates } as typeof guildSettings.$inferInsert)
    .onConflictDoUpdate({ target: guildSettings.guildId, set: updates as typeof guildSettings.$inferInsert });
  const [settings] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).limit(1);
  return NextResponse.json({ ok: true, settings });
}
