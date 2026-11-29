import { sql, eq } from "drizzle-orm";
import {
  ChannelType,
  PermissionFlagsBits,
  type Client,
  type GuildMember
} from "discord.js";
import { getDb, moderationCases, auditLogs, guildSettings, ticketCategories, rolePanels } from "@1964/database";
import { ticketPanelMessage, rolePanelMessage } from "../components/ticket-ui";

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
        await getDb().execute(sql`UPDATE jobs SET status='completed',locked_until=NULL,updated_at=now(),last_error=NULL WHERE id=${job.id}`);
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

function requiredPermission(action: string): bigint {
  if (action === "warn" || action === "timeout" || action === "untimeout") return PermissionFlagsBits.ModerateMembers;
  if (action === "kick") return PermissionFlagsBits.KickMembers;
  if (action === "ban") return PermissionFlagsBits.BanMembers;
  if (action === "create_channel" || action === "edit_channel" || action === "delete_channel" || action === "ticket_panel" || action === "ticket_category_panel") return PermissionFlagsBits.ManageChannels;
  if (action === "create_role" || action === "edit_role" || action === "assign_role" || action === "remove_role" || action === "publish_role_panel") return PermissionFlagsBits.ManageRoles;
  if (action === "rename_server") return PermissionFlagsBits.ManageGuild;
  throw new Error(`Unsupported administration action: ${action}`);
}

async function authorizeActor(guildId: string, actorUserId: string, action: string, client: Client): Promise<GuildMember> {
  if (!/^\d{15,22}$/.test(actorUserId)) throw new Error("Missing or invalid dashboard operator ID.");
  const guild = await client.guilds.fetch(guildId);
  const actor = await guild.members.fetch(actorUserId).catch(() => null);
  if (!actor) throw new Error("The dashboard operator is no longer a member of this server.");
  if (actor.id !== guild.ownerId && !actor.permissions.has(PermissionFlagsBits.Administrator)) {
    const permission = requiredPermission(action);
    if (!actor.permissions.has(permission)) throw new Error("Your Discord role no longer has permission to perform this action.");
  }
  return actor;
}

function assertTargetBelowActor(actor: GuildMember, target: GuildMember, guildOwnerId: string): void {
  if (target.id === guildOwnerId) throw new Error("The server owner cannot be targeted by this action.");
  if (actor.id !== guildOwnerId && actor.roles.highest.comparePositionTo(target.roles.highest) <= 0) {
    throw new Error("Your highest role must be above the target member's highest role.");
  }
}

async function processAdminAction(payload:Record<string,unknown>, client:Client):Promise<void> {
  const guildId = String(payload.guildId ?? "");
  const actorUserId = String(payload.actorUserId ?? "");
  const action = String(payload.action ?? "");
  const reason = String(payload.reason ?? "No reason provided").slice(0, 500);
  if (!guildId || !action) throw new Error("admin_action requires guildId and action");

  const guild = await client.guilds.fetch(guildId);
  const actor = await authorizeActor(guildId, actorUserId, action, client);
  let targetId: string | null = null;
  let metadata: Record<string,unknown> = { action, reason };

  if (["warn","timeout","untimeout","kick","ban"].includes(action)) {
    const userId = String(payload.targetUserId ?? "");
    if (!/^\d{15,22}$/.test(userId)) throw new Error("A valid target user ID is required.");
    targetId = userId;
    const member = await guild.members.fetch(userId).catch(() => null);

    if (action !== "ban" && !member) throw new Error("Member is not in this server.");
    if (member) assertTargetBelowActor(actor, member, guild.ownerId);

    let expiresAt: Date | null = null;
    if (action === "warn") {
      await member!.send({ content: `You have received a warning in **${guild.name}**. Reason: ${reason}` }).catch(() => undefined);
    } else if (action === "timeout") {
      const seconds = Number(payload.durationSeconds);
      if (!Number.isInteger(seconds) || seconds < 60 || seconds > 2_419_200) throw new Error("Timeout duration must be from 60 seconds to 28 days.");
      if (!member!.moderatable) throw new Error("The bot's highest role must be above the target and it needs Moderate Members permission.");
      await member!.timeout(seconds * 1000, reason);
      expiresAt = new Date(Date.now() + seconds * 1000);
      metadata.durationSeconds = seconds;
    } else if (action === "untimeout") {
      if (!member!.moderatable) throw new Error("The bot cannot moderate this member because of role hierarchy or permissions.");
      await member!.timeout(null, reason);
    } else if (action === "kick") {
      if (!member!.kickable) throw new Error("The bot cannot kick this member because of role hierarchy or permissions.");
      await member!.kick(reason);
    } else if (action === "ban") {
      if (member && !member.bannable) throw new Error("The bot cannot ban this member because of role hierarchy or permissions.");
      await guild.members.ban(userId, { reason });
    }

    await getDb().insert(moderationCases).values({
      guildId, targetUserId: userId, moderatorUserId: actorUserId,
      action, reason, expiresAt
    });
  } else if (action === "create_channel") {
    const name = String(payload.name ?? "");
    const channelType = String(payload.channelType ?? "");
    if (!name || !["text","voice","category"].includes(channelType)) throw new Error("Invalid channel name or type.");
    const type = channelType === "voice" ? ChannelType.GuildVoice
      : channelType === "category" ? ChannelType.GuildCategory : ChannelType.GuildText;
    const parentId = payload.parentId ? String(payload.parentId) : undefined;
    const created = await guild.channels.create({
      name, type, parent: parentId,
      reason: `Created from 1964 dashboard by ${actorUserId}`
    });
    targetId = created.id;
    metadata = { action, name, channelType };
  } else if (action === "create_role") {
    const name = String(payload.name ?? "").trim();
    if (!name || name.length > 100) throw new Error("Role name must be 1–100 characters.");
    const created = await guild.roles.create({
      name, permissions: [],
      reason: `Created from 1964 dashboard by ${actorUserId}`
    });
    targetId = created.id;
    metadata = { action, name };
  } else if (action === "assign_role" || action === "remove_role") {
    const userId = String(payload.targetUserId ?? "");
    const roleId = String(payload.roleId ?? "");
    if (!/^\d{15,22}$/.test(userId) || !/^\d{15,22}$/.test(roleId)) throw new Error("Valid member and role IDs are required.");
    const member = await guild.members.fetch(userId);
    assertTargetBelowActor(actor, member, guild.ownerId);
    const role = await guild.roles.fetch(roleId);
    if (!role || role.managed || role.id === guild.id) throw new Error("This role cannot be assigned or removed.");
    if (!role.editable) throw new Error("The bot's highest role must be above the selected role.");
    if (actor.id !== guild.ownerId && !actor.permissions.has(PermissionFlagsBits.Administrator) &&
        role.comparePositionTo(actor.roles.highest) >= 0) {
      throw new Error("Your highest role must be above the selected role.");
    }
    if (action === "assign_role") await member.roles.add(role, reason);
    else await member.roles.remove(role, reason);
    targetId = userId;
    metadata = { action, roleId, reason };
  } else if (action === "rename_server") {
    const name = String(payload.name ?? "").trim();
    if (name.length < 2 || name.length > 100) throw new Error("Server name must be 2–100 characters.");
    await guild.edit({ name, reason: `Renamed from 1964 dashboard by ${actorUserId}` });
    targetId = guild.id;
    metadata = { action, name };
  } else if (action === "edit_channel") {
    const channelId = String(payload.channelId ?? "");
    const channel = await guild.channels.fetch(channelId);
    if (!channel) throw new Error("Channel not found.");
    const name = payload.name ? String(payload.name) : undefined;
    const topic = payload.topic ? String(payload.topic) : undefined;
    if (name) await channel.setName(name, reason);
    if (topic) {
      if (!("setTopic" in channel) || typeof channel.setTopic !== "function") {
        throw new Error("This channel type does not support a topic.");
      }
      await channel.setTopic(topic, reason);
    }
    targetId = channelId;
    metadata = { action, channelId, name: name ?? null, topicChanged: Boolean(topic) };
  } else if (action === "edit_role") {
    const roleId = String(payload.roleId ?? "");
    const role = await guild.roles.fetch(roleId);
    if (!role || role.managed || role.id === guild.id) throw new Error("This role cannot be edited.");
    if (!role.editable) throw new Error("The bot's highest role must be above the selected role.");
    if (actor.id !== guild.ownerId && !actor.permissions.has(PermissionFlagsBits.Administrator) &&
        role.comparePositionTo(actor.roles.highest) >= 0) {
      throw new Error("Your highest role must be above the selected role.");
    }
    const name = payload.name ? String(payload.name).trim() : undefined;
    const color = payload.color ? Number.parseInt(String(payload.color).slice(1), 16) : undefined;
    if (name && (name.length < 1 || name.length > 100)) throw new Error("Role name must be 1–100 characters.");
    if (color !== undefined && (!Number.isInteger(color) || color < 0 || color > 0xffffff)) throw new Error("Invalid role color.");
    await role.edit({ ...(name ? { name } : {}), ...(color !== undefined ? { color } : {}) }, reason);
    targetId = roleId;
    metadata = { action, roleId, name: name ?? null, color: color ?? null };
  } else if (action === "delete_channel") {
    const channelId = String(payload.channelId ?? "");
    const channel = await guild.channels.fetch(channelId);
    if (!channel) throw new Error("Channel not found.");
    targetId = channelId;
    await channel.delete(reason);
    metadata = { action, channelId };
  } else if (action === "ticket_panel" || action === "ticket_category_panel") {
    const channelId = String(payload.channelId ?? "");
    const channel = await guild.channels.fetch(channelId);
    if (!channel?.isTextBased() || !("send" in channel)) throw new Error("Ticket panel destination must be a text channel.");
    const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).limit(1);
    if (!config?.ticketsEnabled) throw new Error("Enable the ticket system before publishing its panel.");
    const categories = await getDb().select().from(ticketCategories).where(and(
      eq(ticketCategories.guildId, guildId),
      eq(ticketCategories.enabled, true)
    ));
    await channel.send(ticketPanelMessage(categories));
    targetId = channelId;
    metadata = { action, channelId, categoryCount: categories.length };
  } else if (action === "publish_role_panel") {
    const panelId = String(payload.panelId ?? "");
    const [panel] = await getDb().select().from(rolePanels).where(and(
      eq(rolePanels.id, panelId),
      eq(rolePanels.guildId, guildId),
      eq(rolePanels.enabled, true)
    )).limit(1);
    if (!panel) throw new Error("Role panel not found or disabled.");
    const channel = await guild.channels.fetch(panel.channelId);
    if (!channel?.isTextBased() || !("send" in channel)) throw new Error("Role panel destination must be a text channel.");
    const options = Array.isArray(panel.options)
      ? panel.options as Array<{roleId:string;label:string;emoji?:string|null}>
      : [];
    if (!options.length || options.length > 25) throw new Error("Role panel must contain 1–25 valid buttons.");
    const blocked = [
      PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild,
      PermissionFlagsBits.ManageRoles, PermissionFlagsBits.ManageChannels,
      PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageMessages,
      PermissionFlagsBits.ManageThreads, PermissionFlagsBits.ModerateMembers,
      PermissionFlagsBits.KickMembers, PermissionFlagsBits.BanMembers,
      PermissionFlagsBits.MentionEveryone
    ];
    for (const option of options) {
      const role = await guild.roles.fetch(option.roleId).catch(() => null);
      if (!role || role.managed || role.id === guild.id || !role.editable) {
        throw new Error(`Role ${option.roleId} is not assignable by the bot.`);
      }
      if (role.permissions.any(blocked)) {
        throw new Error(`Role ${role.name} contains staff permissions and cannot be self-assigned.`);
      }
    }
    const message = await channel.send(rolePanelMessage(panel.id, panel.title, panel.description, options));
    await getDb().update(rolePanels).set({ messageId: message.id, updatedAt: new Date() })
      .where(eq(rolePanels.id, panel.id));
    targetId = message.id;
    metadata = { action, panelId, channelId: panel.channelId, messageId: message.id, optionCount: options.length };
  } else {
    throw new Error(`Unsupported administration action: ${action}`);
  }

  await getDb().insert(auditLogs).values({
    guildId, actorUserId: actorUserId || null,
    action: `admin.${action}`, targetId, metadata
  });
}
