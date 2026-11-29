import { ChannelType, PermissionFlagsBits } from "discord.js";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import {
  getDb,
  guildSettings,
  ticketCategories,
  rolePanels,
  autoResponses
} from "@1964/database";
import { discord } from "../client.js";
import { rolePanelMessage } from "../components/ticket-ui";
import {
  defineTool,
  defineModule,
  guildId,
  snowflake,
  textUpTo,
  intIn,
  structured
} from "./define.js";

const safeSelfRolePermissions = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.MentionEveryone
];

const ticketCategorySummary = z.object({
  id: z.string(),
  name: z.string(),
  categoryChannelId: z.string().nullable(),
  supportRoleId: z.string().nullable(),
  description: z.string(),
  emoji: z.string(),
  enabled: z.boolean()
});

const rolePanelSummary = z.object({
  id: z.string(),
  channelId: z.string(),
  messageId: z.string().nullable(),
  title: z.string(),
  description: z.string(),
  options: z.array(z.object({ roleId: z.string(), label: z.string(), emoji: z.string().optional() })),
  enabled: z.boolean()
});

const autoResponseSummary = z.object({
  id: z.string(),
  trigger: z.string(),
  matchType: z.string(),
  response: z.string(),
  cooldownSeconds: z.number(),
  enabled: z.boolean()
});

const tools = [
  defineTool({
    name: "discord_list_ticket_categories",
    description: "List the configured 1964 ticket departments for this server, including their Discord parent category, support role, description, emoji and enabled state. Read-only.",
    annotations: { title: "List ticket departments", readOnlyHint: true, openWorldHint: true },
    schema: z.object({ guild_id: guildId }),
    outputSchema: z.object({ categories: z.array(ticketCategorySummary) }),
    handle: async ({ guild_id }) => {
      const rows = await getDb().select().from(ticketCategories)
        .where(eq(ticketCategories.guildId, guild_id))
        .orderBy(desc(ticketCategories.createdAt));
      return structured({ categories: rows.map(row => ({
        id: row.id,
        name: row.name,
        categoryChannelId: row.categoryChannelId,
        supportRoleId: row.supportRoleId,
        description: row.description,
        emoji: row.emoji,
        enabled: row.enabled
      })) });
    }
  }),
  defineTool({
    name: "discord_create_ticket_category",
    description: "Create a ticket department and its real Discord category channel. Optionally route tickets to a support role. Members can choose departments from a published 1964 ticket panel. Requires Manage Channels. This creates a channel and a database configuration record.",
    annotations: { title: "Create ticket department", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      name: textUpTo(80),
      description: textUpTo(1000).optional(),
      support_role_id: snowflake.optional(),
      emoji: textUpTo(16).optional()
    }),
    outputSchema: ticketCategorySummary,
    handle: async ({ guild_id, name, description, support_role_id, emoji }) => {
      const guild = await discord.guilds.fetch(guild_id);
      if (support_role_id) {
        const role = await guild.roles.fetch(support_role_id);
        if (!role || role.id === guild.id || role.managed) throw new Error("Support role was not found or cannot be used.");
      }
      const channel = await guild.channels.create({
        name: name.toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,90) || "tickets",
        type: ChannelType.GuildCategory,
        reason: "1964 ticket department setup"
      });
      try {
        const [row] = await getDb().insert(ticketCategories).values({
          guildId: guild_id,
          name,
          categoryChannelId: channel.id,
          supportRoleId: support_role_id ?? null,
          description: description ?? "",
          emoji: emoji || "🎫",
          enabled: true
        }).returning();
        return structured({
          id: row.id,
          name: row.name,
          categoryChannelId: row.categoryChannelId,
          supportRoleId: row.supportRoleId,
          description: row.description,
          emoji: row.emoji,
          enabled: row.enabled
        });
      } catch (error) {
        await channel.delete("Rollback: ticket category record could not be created").catch(() => undefined);
        throw error;
      }
    }
  }),
  defineTool({
    name: "discord_list_role_panels",
    description: "List the server's 1964 self-service role button panels and their button options. Read-only.",
    annotations: { title: "List self-role panels", readOnlyHint: true, openWorldHint: true },
    schema: z.object({ guild_id: guildId }),
    outputSchema: z.object({ panels: z.array(rolePanelSummary) }),
    handle: async ({ guild_id }) => {
      const rows = await getDb().select().from(rolePanels)
        .where(eq(rolePanels.guildId, guild_id))
        .orderBy(desc(rolePanels.createdAt));
      return structured({ panels: rows.map(row => ({
        id: row.id,
        channelId: row.channelId,
        messageId: row.messageId,
        title: row.title,
        description: row.description,
        options: Array.isArray(row.options) ? row.options as Array<{roleId:string;label:string;emoji?:string}> : [],
        enabled: row.enabled
      })) });
    }
  }),
  defineTool({
    name: "discord_create_role_panel",
    description: "Create and publish a self-service role button panel in a text channel. Members can press a button to add a role and press it again to remove it. Roles with staff/admin permissions, managed roles and roles above the bot are refused. Requires Manage Roles and Send Messages.",
    annotations: { title: "Create self-role panel", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      channel_id: snowflake,
      title: textUpTo(256),
      description: textUpTo(4000).optional(),
      options: z.array(z.object({
        role_id: snowflake,
        label: textUpTo(80),
        emoji: textUpTo(16).optional()
      })).min(1).max(25)
    }),
    outputSchema: z.object({ id: z.string(), messageId: z.string(), channelId: z.string(), optionCount: z.number() }),
    handle: async ({ guild_id, channel_id, title, description, options }) => {
      const guild = await discord.guilds.fetch(guild_id);
      const channel = await guild.channels.fetch(channel_id);
      if (!channel || !channel.isTextBased() || !("send" in channel)) throw new Error("Destination must be a text channel in this server.");
      const seen = new Set<string>();
      const storedOptions = [];
      for (const option of options) {
        if (seen.has(option.role_id)) throw new Error("A role may only appear once in a panel.");
        seen.add(option.role_id);
        const role = await guild.roles.fetch(option.role_id);
        if (!role || role.id === guild.id || role.managed || !role.editable) throw new Error(`Role ${option.role_id} is not assignable by the bot.`);
        if (role.permissions.any(safeSelfRolePermissions)) throw new Error(`Role ${role.name} contains staff-level permissions and cannot be self-assigned.`);
        storedOptions.push({ roleId: option.role_id, label: option.label, emoji: option.emoji ?? null });
      }
      const [panel] = await getDb().insert(rolePanels).values({
        guildId: guild_id,
        channelId: channel_id,
        title,
        description: description ?? "Choose the roles you want. Press the same button again to remove a role.",
        options: storedOptions,
        enabled: true
      }).returning();
      try {
        const message = await channel.send(rolePanelMessage(panel.id, panel.title, panel.description, storedOptions));
        await getDb().update(rolePanels).set({ messageId: message.id, updatedAt: new Date() })
          .where(eq(rolePanels.id, panel.id));
        return structured({ id: panel.id, messageId: message.id, channelId: channel.id, optionCount: storedOptions.length });
      } catch (error) {
        await getDb().delete(rolePanels).where(eq(rolePanels.id, panel.id));
        throw error;
      }
    }
  }),
  defineTool({
    name: "discord_set_join_auto_roles",
    description: "Configure up to 20 roles to be automatically assigned when a new member joins. Requires the Server Members privileged Gateway intent to be enabled in the Discord Developer Portal and on the 1964 Render worker. Only assignable, non-managed roles without staff-level permissions are accepted.",
    annotations: { title: "Configure join auto-roles", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      role_ids: z.array(snowflake).max(20)
    }),
    outputSchema: z.object({ roleIds: z.array(z.string()), note: z.string() }),
    handle: async ({ guild_id, role_ids }) => {
      const guild = await discord.guilds.fetch(guild_id);
      const unique = [...new Set(role_ids)];
      for (const id of unique) {
        const role = await guild.roles.fetch(id);
        if (!role || role.id === guild.id || role.managed || !role.editable) throw new Error(`Role ${id} is not assignable by the bot.`);
        if (role.permissions.any(safeSelfRolePermissions)) throw new Error(`Role ${role.name} contains staff-level permissions and cannot be auto-assigned.`);
      }
      const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId, guild_id)).limit(1);
      const settings = { ...((config?.settings ?? {}) as Record<string, unknown>), autoRoleIds: unique };
      await getDb().insert(guildSettings).values({ guildId: guild_id, settings, updatedAt: new Date() })
        .onConflictDoUpdate({ target: guildSettings.guildId, set: { settings, updatedAt: new Date() } });
      return structured({
        roleIds: unique,
        note: "Auto-roles are configured. The Server Members privileged intent must be enabled for join events to be received."
      });
    }
  }),
  defineTool({
    name: "discord_list_auto_responses",
    description: "List the configured keyword-triggered customer support replies, including match type and cooldown. Read-only.",
    annotations: { title: "List automatic replies", readOnlyHint: true, openWorldHint: true },
    schema: z.object({ guild_id: guildId }),
    outputSchema: z.object({ responses: z.array(autoResponseSummary) }),
    handle: async ({ guild_id }) => {
      const rows = await getDb().select().from(autoResponses)
        .where(eq(autoResponses.guildId, guild_id)).orderBy(desc(autoResponses.createdAt));
      return structured({ responses: rows.map(row => ({
        id: row.id, trigger: row.trigger, matchType: row.matchType,
        response: row.response, cooldownSeconds: row.cooldownSeconds, enabled: row.enabled
      })) });
    }
  }),
  defineTool({
    name: "discord_create_auto_response",
    description: "Add a basic automatic customer reply. Trigger matching may be exact, contains, or starts_with. Replies support {user}, {mention}, {server} and {channel}; a per-member cooldown prevents repeated spam. Requires Message Content privileged intent for messages from other members.",
    annotations: { title: "Create automatic reply", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      trigger: textUpTo(100),
      match_type: z.enum(["exact","contains","starts_with"]).default("contains"),
      response: textUpTo(1900),
      cooldown_seconds: intIn(0,86400).default(30)
    }),
    outputSchema: autoResponseSummary,
    handle: async ({ guild_id, trigger, match_type, response, cooldown_seconds }) => {
      const [row] = await getDb().insert(autoResponses).values({
        guildId: guild_id,
        trigger,
        matchType: match_type,
        response,
        cooldownSeconds: cooldown_seconds,
        enabled: true
      }).returning();
      return structured({
        id: row.id, trigger: row.trigger, matchType: row.matchType,
        response: row.response, cooldownSeconds: row.cooldownSeconds, enabled: row.enabled
      });
    }
  }),
  defineTool({
    name: "discord_send_customer_reply",
    description: "Send a staff-written customer-support reply to a text channel in the selected server. This is useful for answering a question in a ticket. Mentions are disabled by default to avoid accidental mass pings.",
    annotations: { title: "Send customer reply", readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    schema: z.object({
      guild_id: guildId,
      channel_id: snowflake,
      content: textUpTo(1900)
    }),
    outputSchema: z.object({ messageId: z.string(), channelId: z.string() }),
    handle: async ({ guild_id, channel_id, content }) => {
      const guild = await discord.guilds.fetch(guild_id);
      const channel = await guild.channels.fetch(channel_id);
      if (!channel || !channel.isTextBased() || !("send" in channel)) throw new Error("Channel is not a sendable text channel in this server.");
      const message = await channel.send({ content, allowedMentions: { parse: [] } });
      return structured({ messageId: message.id, channelId: channel.id });
    }
  })
];

export default defineModule(tools);
