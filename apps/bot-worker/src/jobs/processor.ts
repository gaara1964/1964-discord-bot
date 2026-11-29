import { sql } from "drizzle-orm";
import {
  ChannelType,
  PermissionFlagsBits,
  type Client
} from "discord.js";
import { getDb, moderationCases, auditLogs } from "@1964/database";
import { ticketPanelMessage } from "../components/ticket-ui";

type ClaimedJob = { id:string; queue:string; payload:Record<string,unknown>; attempts:number; max_attempts:number };

export function startJobProcessor(client: Client): () => void {
  let running = false;
  const poll = async () => {
    if (running) return;
    running = true;
    try {
      const rows = await getDb().execute(sql`
        WITH candidate AS (
          SELECT id FROM jobs
          WHERE (status='pending' AND available_at <= now())
             OR (status='processing' AND locked_until < now())
          ORDER BY available_at ASC
          LIMIT 1
          FOR UPDATE SKIP LOCKED
        )
        UPDATE jobs AS job
        SET status='processing', attempts=job.attempts+1,
            locked_until=now()+interval '60 seconds', updated_at=now()
        FROM candidate
        WHERE job.id=candidate.id
        RETURNING job.id,job.queue,job.payload,job.attempts,job.max_attempts
      `) as unknown as ClaimedJob[];
      const job = rows[0];
      if (!job) return;

      try {
        await processJob(job,client);
        await getDb().execute(sql`UPDATE jobs SET status='completed',locked_until=NULL,updated_at=now() WHERE id=${job.id}`);
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0,2000) : "Unknown job error";
        if (job.attempts >= job.max_attempts) {
          await getDb().execute(sql`UPDATE jobs SET status='dead',locked_until=NULL,last_error=${message},updated_at=now() WHERE id=${job.id}`);
        } else {
          const delay = Math.min(3600,2 ** job.attempts * 5);
          await getDb().execute(sql`UPDATE jobs SET status='pending',locked_until=NULL,available_at=now()+(${delay} * interval '1 second'),last_error=${message},updated_at=now() WHERE id=${job.id}`);
        }
      }
    } catch (error) {
      console.error("[jobs] poll failed",error);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void poll(),5000);
  void poll();
  return () => clearInterval(timer);
}

async function processJob(job:ClaimedJob,client:Client):Promise<void> {
  if(job.queue === "send_message") {
    const channelId = String(job.payload.channelId ?? "");
    const content = String(job.payload.content ?? "");
    if(!channelId || !content) throw new Error("send_message requires channelId and content");
    const channel = await client.channels.fetch(channelId);
    if(!channel?.isTextBased() || !("send" in channel)) throw new Error("Target channel is not text-based");
    await channel.send({content});
    return;
  }
  if (job.queue === "admin_action") {
    await processAdminAction(job.payload, client);
    return;
  }
  throw new Error(`Unsupported job queue: ${job.queue}`);
}

async function processAdminAction(payload:Record<string,unknown>, client:Client):Promise<void> {
  const guildId = String(payload.guildId ?? "");
  const actorUserId = String(payload.actorUserId ?? "");
  const action = String(payload.action ?? "");
  const reason = String(payload.reason ?? "No reason provided").slice(0, 500);
  if (!guildId || !action) throw new Error("admin_action requires guildId and action");

  const guild = await client.guilds.fetch(guildId);
  let targetId: string | null = null;
  let metadata: Record<string,unknown> = { action, reason };

  if (["warn","timeout","untimeout","kick","ban"].includes(action)) {
    const userId = String(payload.targetUserId ?? "");
    if (!/^\d{15,22}$/.test(userId)) throw new Error("A valid target user ID is required.");
    targetId = userId;
    const member = action === "ban" ? null : await guild.members.fetch(userId).catch(() => null);
    if (action !== "ban" && !member) throw new Error("Member is not in this server.");

    let expiresAt: Date | null = null;
    if (action === "warn") {
      await member?.send({ content: `You have received a warning in **${guild.name}**. Reason: ${reason}` }).catch(() => undefined);
    } else if (action === "timeout") {
      const seconds = Number(payload.durationSeconds);
      if (!Number.isInteger(seconds) || seconds < 60 || seconds > 2_419_200) throw new Error("Timeout duration must be from 60 seconds to 28 days.");
      await member!.timeout(seconds * 1000, reason);
      expiresAt = new Date(Date.now() + seconds * 1000);
      metadata.durationSeconds = seconds;
    } else if (action === "untimeout") {
      await member!.timeout(null, reason);
    } else if (action === "kick") {
      await member!.kick(reason);
    } else if (action === "ban") {
      await guild.members.ban(userId, { reason });
    }

    await getDb().insert(moderationCases).values({
      guildId,
      targetUserId: userId,
      moderatorUserId: actorUserId,
      action,
      reason,
      expiresAt
    });
  } else if (action === "create_channel") {
    const name = String(payload.name ?? "");
    const channelType = String(payload.channelType ?? "");
    const type = channelType === "voice" ? ChannelType.GuildVoice
      : channelType === "category" ? ChannelType.GuildCategory
      : ChannelType.GuildText;
    const parentId = payload.parentId ? String(payload.parentId) : undefined;
    const created = await guild.channels.create({
      name,
      type,
      parent: parentId,
      reason: `Created from 1964 dashboard by ${actorUserId}`
    });
    targetId = created.id;
    metadata = { action, name, channelType };
  } else if (action === "create_role") {
    const name = String(payload.name ?? "");
    const created = await guild.roles.create({
      name,
      permissions: [],
      reason: `Created from 1964 dashboard by ${actorUserId}`
    });
    targetId = created.id;
    metadata = { action, name };
  } else if (action === "assign_role" || action === "remove_role") {
    const userId = String(payload.targetUserId ?? "");
    const roleId = String(payload.roleId ?? "");
    if (!/^\d{15,22}$/.test(userId) || !/^\d{15,22}$/.test(roleId)) throw new Error("Valid member and role IDs are required.");
    const member = await guild.members.fetch(userId);
    if (action === "assign_role") await member.roles.add(roleId, reason);
    else await member.roles.remove(roleId, reason);
    targetId = userId;
    metadata = { action, roleId, reason };
  } else if (action === "rename_server") {
    const name = String(payload.name ?? "").trim();
    if (name.length < 2 || name.length > 100) throw new Error("Server name must be 2–100 characters.");
    await guild.edit({ name });
    targetId = guild.id;
    metadata = { action, name };
  } else if (action === "delete_channel") {
    const channelId = String(payload.channelId ?? "");
    const channel = await guild.channels.fetch(channelId);
    if (!channel) throw new Error("Channel not found.");
    targetId = channelId;
    await channel.delete(reason);
    metadata = { action, channelId };
  } else if (action === "ticket_panel") {
    const channelId = String(payload.channelId ?? "");
    const channel = await guild.channels.fetch(channelId);
    if (!channel?.isTextBased() || !("send" in channel)) throw new Error("Ticket panel destination must be a text channel.");
    const settings = await import("@1964/database");
    const [config] = await getDb().select().from(settings.guildSettings)
      .where(sql`guild_id = ${guildId}`).limit(1);
    if (!config?.ticketsEnabled) throw new Error("Enable the ticket system before publishing its panel.");
    await channel.send(ticketPanelMessage());
    targetId = channelId;
    metadata = { action, channelId };
  } else {
    throw new Error(`Unsupported administration action: ${action}`);
  }

  await getDb().insert(auditLogs).values({
    guildId,
    actorUserId: actorUserId || null,
    action: `admin.${action}`,
    targetId,
    metadata
  });
}
