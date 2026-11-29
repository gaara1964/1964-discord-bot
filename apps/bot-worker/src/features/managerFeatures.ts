import {
  ActionRowBuilder, AttachmentBuilder, ChannelType, EmbedBuilder, Events,
  ModalBuilder, PermissionFlagsBits, SlashCommandBuilder, StringSelectMenuBuilder,
  TextInputBuilder, TextInputStyle, ButtonBuilder, ButtonStyle,
  type ChatInputCommandInteraction, type Client, type Interaction, type Message,
  type TextChannel
} from "discord.js";
import { and, eq } from "drizzle-orm";
import { generateTicketAssist } from "./managerAi.js";
import {
  getDb, guildSettings, ticketCategories, tickets, ticketTranscripts,
  giveaways, giveawayEntries, orders, moderationCases, auditLogs
} from "@1964/database";

type Settings = Record<string, unknown>;
type SelfRoleCategory = { key: string; label: string; placeholder: string; roleIds: string[] };
type TicketQuestionMap = Record<string, string[]>;
type Giveaway = typeof giveaways.$inferSelect;
const spamWindows = new Map<string, number[]>();

const MANAGER = [
  new SlashCommandBuilder().setName("setup_server").setDescription("Create standard 1964 roles, channels and panels.").setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName("ticket_setup").setDescription("Configure ticket channels and support role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName("panel_channel").setDescription("Ticket panel channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addChannelOption(o => o.setName("logs_channel").setDescription("Private ticket logs channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addChannelOption(o => o.setName("ticket_category").setDescription("Parent category for tickets").addChannelTypes(ChannelType.GuildCategory).setRequired(true))
    .addRoleOption(o => o.setName("support_role").setDescription("Support staff role").setRequired(true)),
  new SlashCommandBuilder().setName("ticket_option_add").setDescription("Add a dropdown ticket department.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o => o.setName("key").setDescription("Unique short key").setRequired(true).setMaxLength(30))
    .addStringOption(o => o.setName("label").setDescription("Visible department name").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("description").setDescription("Ticket opening instructions").setRequired(true).setMaxLength(500))
    .addStringOption(o => o.setName("emoji").setDescription("Department emoji").setRequired(false).setMaxLength(20))
    .addStringOption(o => o.setName("priority").setDescription("Ticket priority").setRequired(false).addChoices(
      { name: "Low", value: "low" }, { name: "Normal", value: "normal" },
      { name: "High", value: "high" }, { name: "Urgent", value: "urgent" }
    ))
    .addRoleOption(o => o.setName("staff_role").setDescription("Optional department-specific support role").setRequired(false))
    .addChannelOption(o => o.setName("category").setDescription("Optional parent category for this department").addChannelTypes(ChannelType.GuildCategory).setRequired(false))
    .addStringOption(o => o.setName("questions").setDescription("Questions separated with | (up to 3)").setRequired(false).setMaxLength(500)),
  new SlashCommandBuilder().setName("ticket_option_remove").setDescription("Remove a ticket department by key.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addStringOption(o => o.setName("key").setDescription("Department key").setRequired(true)),
  new SlashCommandBuilder().setName("ticket_options").setDescription("List ticket departments.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
  new SlashCommandBuilder().setName("ticket_panel").setDescription("Publish the dropdown ticket panel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("channel").setDescription("Panel destination").addChannelTypes(ChannelType.GuildText).setRequired(false)),
  new SlashCommandBuilder().setName("role_panel").setDescription("Publish the self-service role menus.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("channel").setDescription("Panel destination").addChannelTypes(ChannelType.GuildText).setRequired(false)),
  new SlashCommandBuilder().setName("selfrole_category_add").setDescription("Create a self-role category.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption(o => o.setName("key").setDescription("Unique key").setRequired(true).setMaxLength(24))
    .addStringOption(o => o.setName("label").setDescription("Display title").setRequired(true).setMaxLength(80))
    .addStringOption(o => o.setName("placeholder").setDescription("Dropdown placeholder").setRequired(false).setMaxLength(100)),
  new SlashCommandBuilder().setName("selfrole_category_remove").setDescription("Remove a self-role category.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption(o => o.setName("key").setDescription("Category key").setRequired(true)),
  new SlashCommandBuilder().setName("selfrole_role_add").setDescription("Add a safe self-assignable role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption(o => o.setName("category_key").setDescription("Category key").setRequired(true))
    .addRoleOption(o => o.setName("role").setDescription("Role to add").setRequired(true)),
  new SlashCommandBuilder().setName("selfrole_role_remove").setDescription("Remove a role from a self-role category.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addStringOption(o => o.setName("category_key").setDescription("Category key").setRequired(true))
    .addRoleOption(o => o.setName("role").setDescription("Role to remove").setRequired(true)),
  new SlashCommandBuilder().setName("giveaway_create").setDescription("Create a button giveaway.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("prize").setDescription("Prize").setRequired(true).setMaxLength(150))
    .addStringOption(o => o.setName("duration").setDescription("Duration: 30m, 12h, 7d").setRequired(true).setMaxLength(8))
    .addIntegerOption(o => o.setName("winners").setDescription("Winner count").setRequired(false).setMinValue(1).setMaxValue(10)),
  new SlashCommandBuilder().setName("giveaway_reroll").setDescription("Reroll an ended giveaway.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("giveaway_id").setDescription("Giveaway ID").setRequired(true)),
  new SlashCommandBuilder().setName("order_create").setDescription("Create an order record.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addUserOption(o => o.setName("user").setDescription("Customer").setRequired(true))
    .addStringOption(o => o.setName("product").setDescription("Product name").setRequired(true).setMaxLength(120))
    .addStringOption(o => o.setName("notes").setDescription("Staff notes").setRequired(false).setMaxLength(1000)),
  new SlashCommandBuilder().setName("order_status").setDescription("Update an order status.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName("order_id").setDescription("Order UUID").setRequired(true))
    .addStringOption(o => o.setName("status").setDescription("New status").setRequired(true).addChoices(
      { name: "Pending", value: "pending" }, { name: "Paid", value: "paid" },
      { name: "Processing", value: "processing" }, { name: "Delivered", value: "delivered" },
      { name: "Cancelled", value: "cancelled" }, { name: "Refunded", value: "refunded" }
    ))
    .addStringOption(o => o.setName("notes").setDescription("Optional replacement notes").setRequired(false).setMaxLength(1000)),
  new SlashCommandBuilder().setName("customer_add").setDescription("Assign Verified Customer role.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addUserOption(o => o.setName("user").setDescription("Customer").setRequired(true))
    .addStringOption(o => o.setName("order_id").setDescription("Optional order UUID").setRequired(false)),
  new SlashCommandBuilder().setName("warn").setDescription("Record a member warning.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o => o.setName("user").setDescription("Member").setRequired(true))
    .addStringOption(o => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(800)),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout a member.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption(o => o.setName("user").setDescription("Member").setRequired(true))
    .addIntegerOption(o => o.setName("minutes").setDescription("Duration (1–40320 minutes)").setRequired(true).setMinValue(1).setMaxValue(40320))
    .addStringOption(o => o.setName("reason").setDescription("Reason").setRequired(true).setMaxLength(800)),
  new SlashCommandBuilder().setName("purge").setDescription("Delete up to 100 recent messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption(o => o.setName("amount").setDescription("Messages to delete").setMinValue(1).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("ticket_add_user").setDescription("Add a user to this ticket.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addUserOption(o => o.setName("user").setDescription("User to add").setRequired(true)),
  new SlashCommandBuilder().setName("ticket_remove_user").setDescription("Remove a user from this ticket.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addUserOption(o => o.setName("user").setDescription("User to remove").setRequired(true)),
  new SlashCommandBuilder().setName("ticket_rename").setDescription("Rename this ticket.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addStringOption(o => o.setName("name").setDescription("New channel name").setRequired(true).setMaxLength(80)),
  new SlashCommandBuilder().setName("ticket_summary").setDescription("Show a summary of recent ticket messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("ticket_ai_reply").setDescription("Generate a suggested customer reply for this ticket.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("backup_create").setDescription("Export channel and role metadata as JSON.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName("welcome_setup").setDescription("Configure the welcome message.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName("channel").setDescription("Welcome channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
    .addStringOption(o => o.setName("message").setDescription("Use {member}, {user}, {server}, {memberCount}").setRequired(true).setMaxLength(1500))
    .addStringOption(o => o.setName("banner_url").setDescription("Optional https image URL").setRequired(false).setMaxLength(500)),
  new SlashCommandBuilder().setName("welcome_test").setDescription("Send a welcome preview.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  new SlashCommandBuilder().setName("set_chat_channel").setDescription("Configure the public AI help channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName("channel").setDescription("AI chat channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("ai_context_channels").setDescription("Configure AI context channels.")
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .addChannelOption(o => o.setName("memory").setDescription("Memory channel").addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption(o => o.setName("instructions").setDescription("Instructions channel").addChannelTypes(ChannelType.GuildText).setRequired(false))
    .addChannelOption(o => o.setName("knowledge").setDescription("Knowledge channel").addChannelTypes(ChannelType.GuildText).setRequired(false)),
  new SlashCommandBuilder().setName("trap").setDescription("Configure automatic timeout trap channels.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand(s => s.setName("set").setDescription("Enable a trap channel.")
      .addChannelOption(o => o.setName("channel").setDescription("Trap channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addIntegerOption(o => o.setName("minutes").setDescription("Timeout duration (1–60)").setMinValue(1).setMaxValue(60).setRequired(true)))
    .addSubcommand(s => s.setName("unset").setDescription("Disable a trap channel.")
      .addChannelOption(o => o.setName("channel").setDescription("Trap channel").addChannelTypes(ChannelType.GuildText).setRequired(true)))
    .addSubcommand(s => s.setName("duration").setDescription("Change trap duration.")
      .addChannelOption(o => o.setName("channel").setDescription("Trap channel").addChannelTypes(ChannelType.GuildText).setRequired(true))
      .addIntegerOption(o => o.setName("minutes").setDescription("Timeout duration").setMinValue(1).setMaxValue(60).setRequired(true)))
    .addSubcommand(s => s.setName("immune").setDescription("Toggle role immunity.")
      .addRoleOption(o => o.setName("role").setDescription("Role").setRequired(true)))
    .addSubcommand(s => s.setName("list").setDescription("List configured trap channels.")),
  new SlashCommandBuilder().setName("lock").setDescription("Lock a channel or request server lockdown.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand(s => s.setName("channel").setDescription("Lock this channel."))
    .addSubcommand(s => s.setName("unlock").setDescription("Unlock this channel."))
    .addSubcommand(s => s.setName("lockdown").setDescription("Request confirmed server-wide lockdown."))
    .addSubcommand(s => s.setName("unlockall").setDescription("Request confirmed server-wide unlock.")),
  new SlashCommandBuilder().setName("announce").setDescription("Publish a server announcement.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption(o => o.setName("channel").setDescription("Destination").addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addStringOption(o => o.setName("message").setDescription("Announcement").setMaxLength(1900).setRequired(true))
].map(command => command.toJSON());

export const managerCommandDefinitions = MANAGER.filter(command => command.name !== "announce");

async function guildConfig(guildId: string) {
  const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).limit(1);
  return config;
}
async function getSettings(guildId: string): Promise<Settings> {
  const row = await guildConfig(guildId);
  return { ...((row?.settings ?? {}) as Settings) };
}
async function saveSettings(guildId: string, settings: Settings, extra: Record<string, unknown> = {}) {
  await getDb().insert(guildSettings).values({
    guildId, settings, ...extra, updatedAt: new Date()
  }).onConflictDoUpdate({ target: guildSettings.guildId, set: { settings, ...extra, updatedAt: new Date() } });
}
function managerStaff(member: { permissions: { has: (p: bigint) => boolean } }) {
  return [PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageMessages]
    .some(p => member.permissions.has(p));
}
function getDuration(value: string): number {
  const match = /^(\d{1,4})(m|h|d)$/i.exec(value.trim());
  if (!match) throw new Error("Use a duration such as 30m, 12h, or 7d.");
  const multiplier = match[2].toLowerCase() === "m" ? 60_000 : match[2].toLowerCase() === "h" ? 3_600_000 : 86_400_000;
  const duration = Number(match[1]) * multiplier;
  if (duration < 60_000 || duration > 7 * 86_400_000) throw new Error("Giveaways must last from 1 minute to 7 days.");
  return duration;
}
async function ensureRole(guild: NonNullable<ChatInputCommandInteraction["guild"]>, name: string) {
  return guild.roles.cache.find(role => role.name === name) ?? guild.roles.create({ name, reason: "1964 server setup" });
}
async function ensureCategory(guild: NonNullable<ChatInputCommandInteraction["guild"]>, name: string) {
  return guild.channels.cache.find(channel => channel.type === ChannelType.GuildCategory && channel.name === name)
    ?? guild.channels.create({ name, type: ChannelType.GuildCategory });
}
async function ensureChannel(guild: NonNullable<ChatInputCommandInteraction["guild"]>, name: string, parent?: string) {
  return guild.channels.cache.find(channel => channel.type === ChannelType.GuildText && channel.name === name)
    ?? guild.channels.create({ name, type: ChannelType.GuildText, parent });
}
async function ticketSelectPayload(guildId: string) {
  const categories = await getDb().select().from(ticketCategories).where(and(
    eq(ticketCategories.guildId, guildId), eq(ticketCategories.enabled, true)
  ));
  const settings = await getSettings(guildId);
  const keys = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
  const priorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
  const select = new StringSelectMenuBuilder().setCustomId("1964:manager-ticket:select")
    .setPlaceholder("Choose a support department").setMinValues(1).setMaxValues(1)
    .addOptions(categories.slice(0, 25).map(category => {
      const key = Object.keys(keys).find(item => keys[item] === category.id);
      const priority = key && priorities[key] ? priorities[key] : "normal";
      return {
        label: category.name.slice(0, 100), value: category.id,
        description: (category.description || "Open a private ticket").slice(0, 70) + " • " + priority.toUpperCase(),
        emoji: category.emoji || "🎫"
      };
    }));
  return {
    embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("1964 Support")
      .setDescription("Select a department. 1964 will open a private channel for your request.")
      .setFooter({ text: "1964 • Customer support" })],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)]
  };
}
function buildRoleComponents(guild: NonNullable<ChatInputCommandInteraction["guild"]>, categories: SelfRoleCategory[]) {
  const rows: ActionRowBuilder<any>[] = [new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("1964:manager-verify").setLabel("Verify Me").setEmoji("✅").setStyle(ButtonStyle.Success)
  )];
  for (const category of categories.slice(0, 4)) {
    const options = category.roleIds.slice(0, 25).map(id => {
      const role = guild.roles.cache.get(id);
      return role ? { label: role.name.slice(0, 100), value: role.id } : null;
    }).filter((item): item is { label: string; value: string } => Boolean(item));
    if (!options.length) continue;
    const select = new StringSelectMenuBuilder().setCustomId("1964:manager-role:" + category.key)
      .setPlaceholder(category.placeholder.slice(0, 100)).setMinValues(0).setMaxValues(options.length).addOptions(options);
    rows.push(new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select));
  }
  return rows;
}

async function publishRolePanel(
  guild: NonNullable<ChatInputCommandInteraction["guild"]>,
  requestedChannelId?: string
): Promise<string> {
  const settings = await getSettings(guild.id);
  const channelId = requestedChannelId ||
    (typeof settings.rolePanelChannelId === "string" ? settings.rolePanelChannelId : "");
  const channel = channelId ? await guild.channels.fetch(channelId).catch(() => null) : null;
  if (!channel?.isTextBased() || !("send" in channel)) throw new Error("Role panel channel is unavailable.");
  const categories = Array.isArray(settings.selfRoleCategories) ? settings.selfRoleCategories as SelfRoleCategory[] : [];
  const components = buildRoleComponents(guild, categories);
  const payload = {
    embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("Verify and choose your roles")
      .setDescription("Press Verify Me to unlock member channels, then choose notification, gaming, and region roles.")
      .setFooter({ text: "1964 • Self-service roles" })],
    components
  };
  const oldMessageId = typeof settings.rolePanelMessageId === "string" && settings.rolePanelChannelId === channel.id
    ? settings.rolePanelMessageId : "";
  let post = oldMessageId ? await channel.messages.fetch(oldMessageId).catch(() => null) : null;
  if (post) await post.edit(payload);
  else post = await (channel as TextChannel).send(payload);
  settings.rolePanelChannelId = channel.id;
  settings.rolePanelMessageId = post.id;
  await saveSettings(guild.id, settings);
  return channel.id;
}

async function refreshRolePanel(guild: NonNullable<ChatInputCommandInteraction["guild"]>): Promise<void> {
  const settings = await getSettings(guild.id);
  const channelId = typeof settings.rolePanelChannelId === "string" ? settings.rolePanelChannelId : "";
  if (!channelId) return;
  await publishRolePanel(guild, channelId).catch(error => console.warn("[role-panel] refresh failed", error instanceof Error ? error.message : "unknown"));
}

async function refreshTicketPanel(guild: NonNullable<ChatInputCommandInteraction["guild"]>): Promise<void> {
  const settings = await getSettings(guild.id);
  const channelId = typeof settings.ticketPanelChannelId === "string" ? settings.ticketPanelChannelId : "";
  const messageId = typeof settings.ticketPanelMessageId === "string" ? settings.ticketPanelMessageId : "";
  if (!channelId || !messageId) return;
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || !("messages" in channel)) return;
  const message = await channel.messages.fetch(messageId).catch(() => null);
  if (!message) return;
  const payload = await ticketSelectPayload(guild.id);
  await message.edit(payload).catch(() => undefined);
}

async function setupServer(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild!;
  await interaction.deferReply({ ephemeral: true });
  const support = await ensureRole(guild, "Support");
  const moderator = await ensureRole(guild, "Moderator");
  const memberRole = await ensureRole(guild, "Member");
  await ensureRole(guild, "Verified Customer");
  const unverifiedRole = await ensureRole(guild, "Unverified");
  const ticketCategory = await ensureCategory(guild, "TICKETS");
  const staffCategory = await ensureCategory(guild, "STAFF ONLY");
  if (staffCategory.type !== ChannelType.GuildCategory) throw new Error("The staff category could not be created.");
  await staffCategory.permissionOverwrites.edit(guild.roles.everyone, { ViewChannel: false });
  await staffCategory.permissionOverwrites.edit(support, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
  await staffCategory.permissionOverwrites.edit(moderator, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true });
  if (guild.members.me) await staffCategory.permissionOverwrites.edit(guild.members.me, {
    ViewChannel: true, SendMessages: true, ReadMessageHistory: true, ManageChannels: true, ManageMessages: true
  });
  const names = ["ticket-panel", "roles", "announcements", "products", "bot-chat", "ticket-logs", "staff-dashboard", "mod-logs", "order-management", "bot-memory", "bot-instructions", "bot-knowledge"];
  const created: Record<string, string> = {};
  for (const name of names) {
    const channel = await ensureChannel(guild, name, ["ticket-logs", "staff-dashboard", "mod-logs", "order-management", "bot-memory", "bot-instructions", "bot-knowledge"].includes(name) ? staffCategory.id : undefined);
    created[name] = channel.id;
  }
  const settings = await getSettings(guild.id);
  Object.assign(settings, {
    ticketSupportRoleId: support.id, ticketCategoryId: ticketCategory.id,
    ticketLogChannelId: created["ticket-logs"], orderChannelId: created["order-management"],
    aiMemoryChannelId: created["bot-memory"], aiInstructionChannelId: created["bot-instructions"],
    aiKnowledgeChannelId: created["bot-knowledge"], botChatChannelId: created["bot-chat"],
    welcomeMessage: "Welcome {member} to **{server}**! You are member #{memberCount}.",
    blockedInvites: true, maxMentionsPerMessage: 6, maxMessagesPer10Seconds: 7,
    memberRoleId: memberRole.id, unverifiedRoleId: unverifiedRole.id,
    autoRoleIds: [...new Set([...(Array.isArray(settings.autoRoleIds) ? settings.autoRoleIds as string[] : []), unverifiedRole.id])],
    selfRoleCategories: [
      { key: "notifications", label: "Notification Roles", placeholder: "Choose the alerts you want", roleIds: [] },
      { key: "games", label: "Gaming Roles", placeholder: "Choose your games", roleIds: [] },
      { key: "regions", label: "Region Roles", placeholder: "Choose your region", roleIds: [] }
    ]
  });
  const selfRoleGroups = [
    ["notifications", ["Announcements", "Deals Alerts", "Giveaway Alerts", "Tournament Alerts"]],
    ["games", ["Valorant", "Fortnite", "Minecraft", "GTA", "Call of Duty"]],
    ["regions", ["Asia", "Europe", "North America"]]
  ] as const;
  const selfRoleCategories = settings.selfRoleCategories as SelfRoleCategory[];
  for (const [key, roleNames] of selfRoleGroups) {
    const category = selfRoleCategories.find(item => item.key === key);
    if (!category) continue;
    for (const roleName of roleNames) {
      const role = await ensureRole(guild, roleName);
      if (!category.roleIds.includes(role.id)) category.roleIds.push(role.id);
    }
  }
  await saveSettings(guild.id, settings, {
    ticketsEnabled: true, automodEnabled: true,
    welcomeChannelId: created["announcements"], logChannelId: created["mod-logs"]
  });
  const defaults = [
    { key: "support", name: "Support", emoji: "🎫", description: "General server or account help", questions: ["What do you need help with?", "Share any proof, links or screenshots if needed."], priority: "normal" },
    { key: "purchase", name: "Purchase Help", emoji: "🛒", description: "Buying, delivery or product questions", questions: ["Which product are you asking about?", "Do you already have an order ID?"], priority: "high" },
    { key: "report", name: "Report Issue", emoji: "🚨", description: "Report a user, scam, bug or rule break", questions: ["Who or what are you reporting?", "What happened? Include proof if possible."], priority: "urgent" },
    { key: "business", name: "Business", emoji: "🤝", description: "Partnerships, bulk orders or business requests", questions: ["What business request do you have?", "What is the best way for staff to follow up?"], priority: "normal" }
  ];
  const ticketKeys = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
  const ticketQuestions = (settings.ticketQuestions && typeof settings.ticketQuestions === "object" ? settings.ticketQuestions : {}) as TicketQuestionMap;
  const ticketPriorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
  for (const option of defaults) {
    const [exists] = await getDb().select().from(ticketCategories).where(and(
      eq(ticketCategories.guildId, guild.id), eq(ticketCategories.name, option.name)
    )).limit(1);
    let categoryId = exists?.id;
    if (!exists) {
      const [createdCategory] = await getDb().insert(ticketCategories).values({
        guildId: guild.id, name: option.name, emoji: option.emoji, description: option.description,
        categoryChannelId: ticketCategory.id, supportRoleId: support.id, enabled: true
      }).returning({ id: ticketCategories.id });
      categoryId = createdCategory.id;
    }
    ticketKeys[option.key] = categoryId;
    if (!ticketQuestions[option.key]) ticketQuestions[option.key] = option.questions;
    if (!ticketPriorities[option.key]) ticketPriorities[option.key] = option.priority;
  }
  settings.ticketOptionKeys = ticketKeys;
  settings.ticketQuestions = ticketQuestions;
  settings.ticketPriorities = ticketPriorities;
  await saveSettings(guild.id, settings, { ticketsEnabled: true, automodEnabled: true });
  const panel = await guild.channels.fetch(created["ticket-panel"]);
  if (panel?.isTextBased() && "send" in panel) {
    const payload = await ticketSelectPayload(guild.id);
    if (payload.components[0].components.length) {
      const post = await panel.send(payload);
      settings.ticketPanelChannelId = panel.id;
      settings.ticketPanelMessageId = post.id;
    }
  }
  const roleChannel = await guild.channels.fetch(created["roles"]);
  if (roleChannel?.isTextBased() && "send" in roleChannel) {
    const components = buildRoleComponents(guild, settings.selfRoleCategories as SelfRoleCategory[]);
    const rolePost = await roleChannel.send({
      embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("Verify and choose your roles")
        .setDescription("Press Verify Me to unlock the member channels. You can also choose notification, gaming, and region roles.")
        .setFooter({ text: "1964 • Self-service roles" })],
      components
    });
    settings.rolePanelChannelId = roleChannel.id;
    settings.rolePanelMessageId = rolePost.id;
  }
  const knowledgeChannel = await guild.channels.fetch(created["bot-knowledge"]);
  if (knowledgeChannel?.isTextBased() && "send" in knowledgeChannel) {
    await knowledgeChannel.send({
      embeds: [new EmbedBuilder().setColor(0x5865f2).setTitle("Server FAQ and support guidance").setDescription([
        "**How to buy:** Open a Purchase Help ticket and staff will guide you through the order process.",
        "**Delivery time:** Delivery time depends on the product. Staff will confirm timing before payment.",
        "**Refunds:** Refunds and replacements are handled by staff case-by-case. Never share passwords or sensitive information.",
        "**Support:** Open a support ticket and describe the issue clearly with screenshots or proof where possible."
      ].join("\n\n"))],
      allowedMentions: { parse: [] }
    });
  }
  await saveSettings(guild.id, settings, {
    ticketsEnabled: true, automodEnabled: true,
    welcomeChannelId: created["announcements"], logChannelId: created["mod-logs"]
  });
  await interaction.editReply("1964 setup completed. Created or verified core roles, ticket/staff categories, public/staff channels, default ticket departments, a ticket panel, verification button and self-role menus. Review the bot role hierarchy and channel permissions before opening the server.");
}
async function logCase(guildId: string, targetUserId: string, moderatorUserId: string, action: string, reason: string) {
  await getDb().insert(moderationCases).values({ guildId, targetUserId, moderatorUserId, action, reason });
  await getDb().insert(auditLogs).values({ guildId, actorUserId: moderatorUserId, action: "moderation." + action, targetId: targetUserId, metadata: { reason } });
}
async function finishGiveaway(row: Giveaway, client: Client, reroll = false) {
  const entries = await getDb().select().from(giveawayEntries).where(eq(giveawayEntries.giveawayId, row.id));
  const pool = entries.map(entry => entry.userId);
  const winners: string[] = [];
  while (pool.length && winners.length < row.winnerCount) winners.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  if (!reroll) await getDb().update(giveaways).set({ status: "ended", winners, endedAt: new Date() }).where(eq(giveaways.id, row.id));
  else await getDb().update(giveaways).set({ winners }).where(eq(giveaways.id, row.id));
  const channel = await client.channels.fetch(row.channelId).catch(() => null);
  if (channel?.isTextBased() && "send" in channel) {
    await (channel as TextChannel).send({
      embeds: [new EmbedBuilder().setColor(0x57f287).setTitle(reroll ? "Giveaway rerolled" : "Giveaway ended")
        .setDescription(winners.length ? "**Prize:** " + row.prize + "\n**Winner(s):** " + winners.map(id => "<@" + id + ">").join(", ") : "No entries were submitted.")
        .setTimestamp()],
      allowedMentions: { users: winners }
    });
  }
}
async function closeManagerTicket(interaction: Interaction, ticketId: string, client: Client) {
  if (!interaction.isButton() || !interaction.guild || !interaction.guildId) return;
  const [ticket] = await getDb().select().from(tickets).where(and(eq(tickets.id, ticketId), eq(tickets.guildId, interaction.guildId))).limit(1);
  if (!ticket?.channelId || ticket.status === "closed") {
    await interaction.reply({ content: "This ticket is already closed or unavailable.", ephemeral: true });
    return;
  }
  const member = await interaction.guild.members.fetch(interaction.user.id);
  const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId, interaction.guildId)).limit(1);
  const settings = (config?.settings ?? {}) as Settings;
  const [ticketCategory] = ticket.categoryId ? await getDb().select().from(ticketCategories).where(and(
    eq(ticketCategories.id, ticket.categoryId), eq(ticketCategories.guildId, interaction.guildId)
  )).limit(1) : [];
  const supportRole = ticketCategory?.supportRoleId || (typeof settings.ticketSupportRoleId === "string" ? settings.ticketSupportRoleId : "");
  if (ticket.ownerUserId !== member.id && !managerStaff(member) && !(supportRole && member.roles.cache.has(supportRole))) {
    await interaction.reply({ content: "Only the ticket owner or support staff can close this ticket.", ephemeral: true });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  const channel = await client.channels.fetch(ticket.channelId).catch(() => null);
  let transcript = "";
  if (channel?.isTextBased() && "messages" in channel) {
    const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
    transcript = messages ? [...messages.values()].reverse().map(m => "[" + m.createdAt.toISOString() + "] " + m.author.tag + ": " + (m.content || "[attachment/embed]")).join("\n").slice(0, 100000) : "";
  }
  await getDb().insert(ticketTranscripts).values({
    ticketId: ticket.id, guildId: interaction.guildId, channelId: ticket.channelId,
    transcript, closedBy: interaction.user.id
  });
  await getDb().update(tickets).set({ status: "closed", closedAt: new Date(), closeReason: "Closed by " + interaction.user.tag })
    .where(eq(tickets.id, ticket.id));
  if (channel && "permissionOverwrites" in channel) {
    await channel.permissionOverwrites.edit(ticket.ownerUserId, { SendMessages: false }).catch(() => undefined);
    if ("setName" in channel) await channel.setName(("closed-" + channel.name).slice(0, 95)).catch(() => undefined);
  }
  const logId = typeof settings.ticketLogChannelId === "string" ? settings.ticketLogChannelId : config?.logChannelId;
  if (logId && transcript) {
    const log = await interaction.guild.channels.fetch(logId).catch(() => null);
    if (log?.isTextBased() && "send" in log) {
      await (log as TextChannel).send({
        content: "Ticket transcript for " + ticket.id + " (closed by <@" + interaction.user.id + ">).",
        files: [new AttachmentBuilder(Buffer.from(transcript, "utf8"), { name: "ticket-" + ticket.id.slice(0, 8) + ".txt" })]
      }).catch(() => undefined);
    }
  }
  await interaction.editReply("Ticket closed and transcript saved.");
}

export async function handleManagerCommand(interaction: ChatInputCommandInteraction): Promise<boolean> {
  const name = interaction.commandName;
  if (!MANAGER.some(command => command.name === name)) return false;
  if (!interaction.guild || !interaction.guildId) {
    await interaction.reply({ content: "Use this command inside a server.", ephemeral: true });
    return true;
  }
  const guild = interaction.guild;
  const db = getDb();
  try {
    if (name === "setup_server") { await setupServer(interaction); return true; }
    if (name === "ticket_setup") {
      const panel = interaction.options.getChannel("panel_channel", true);
      const logs = interaction.options.getChannel("logs_channel", true);
      const parent = interaction.options.getChannel("ticket_category", true);
      const role = interaction.options.getRole("support_role", true);
      const settings = await getSettings(guild.id);
      Object.assign(settings, { ticketPanelChannelId: panel.id, ticketLogChannelId: logs.id, ticketCategoryId: parent.id, ticketSupportRoleId: role.id });
      await saveSettings(guild.id, settings, { ticketsEnabled: true });
      const payload = await ticketSelectPayload(guild.id);
      const post = await (panel as TextChannel).send(payload);
      settings.ticketPanelMessageId = post.id;
      await saveSettings(guild.id, settings, { ticketsEnabled: true });
      await interaction.reply({ content: "Ticket system configured and panel published in <#" + panel.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "ticket_option_add") {
      const key = interaction.options.getString("key", true).toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 30);
      const label = interaction.options.getString("label", true);
      const description = interaction.options.getString("description", true);
      const emoji = interaction.options.getString("emoji") || "🎫";
      const priority = interaction.options.getString("priority") || "normal";
      const staffRole = interaction.options.getRole("staff_role");
      const selectedCategory = interaction.options.getChannel("category");
      const questions = (interaction.options.getString("questions") || "What do you need help with?|Extra details, proof, or order ID").split("|").map(v => v.trim()).filter(Boolean).slice(0, 3);
      const settings = await getSettings(guild.id);
      const keys = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
      const oldId = keys[key];
      let categoryId = "";
      if (oldId) {
        const [old] = await db.select().from(ticketCategories).where(and(eq(ticketCategories.id, oldId), eq(ticketCategories.guildId, guild.id))).limit(1);
        if (old) {
          categoryId = old.id;
          await db.update(ticketCategories).set({
            name: label, description, emoji, enabled: true,
            supportRoleId: staffRole?.id ?? (typeof settings.ticketSupportRoleId === "string" ? settings.ticketSupportRoleId : null),
            categoryChannelId: selectedCategory?.id ?? (typeof settings.ticketCategoryId === "string" ? settings.ticketCategoryId : null),
            updatedAt: new Date()
          }).where(eq(ticketCategories.id, old.id));
        }
      }
      if (!categoryId) {
        const [created] = await db.insert(ticketCategories).values({
          guildId: guild.id, name: label, description, emoji, enabled: true,
          supportRoleId: staffRole?.id ?? (typeof settings.ticketSupportRoleId === "string" ? settings.ticketSupportRoleId : null),
          categoryChannelId: selectedCategory?.id ?? (typeof settings.ticketCategoryId === "string" ? settings.ticketCategoryId : null)
        }).returning({ id: ticketCategories.id });
        categoryId = created.id;
      }
      keys[key] = categoryId;
      settings.ticketOptionKeys = keys;
      const priorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
      priorities[key] = priority;
      settings.ticketPriorities = priorities;
      const questionMap = (settings.ticketQuestions && typeof settings.ticketQuestions === "object" ? settings.ticketQuestions : {}) as TicketQuestionMap;
      questionMap[key] = questions;
      settings.ticketQuestions = questionMap;
      await saveSettings(guild.id, settings, { ticketsEnabled: true });
      await refreshTicketPanel(guild);
      await interaction.reply({ content: "Ticket department **" + label + "** saved (priority: " + priority + ") with " + questions.length + " intake question(s).", ephemeral: true });
      return true;
    }
    if (name === "ticket_option_remove") {
      const key = interaction.options.getString("key", true).toLowerCase();
      const settings = await getSettings(guild.id);
      const keys = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
      const id = keys[key];
      if (!id) { await interaction.reply({ content: "No ticket department has that key.", ephemeral: true }); return true; }
      await db.delete(ticketCategories).where(and(eq(ticketCategories.id, id), eq(ticketCategories.guildId, guild.id)));
      delete keys[key];
      settings.ticketOptionKeys = keys;
      const priorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
      delete priorities[key];
      settings.ticketPriorities = priorities;
      await saveSettings(guild.id, settings);
      await refreshTicketPanel(guild);
      await interaction.reply({ content: "Ticket department removed. Existing tickets are retained.", ephemeral: true });
      return true;
    }
    if (name === "ticket_options") {
      const rows = await db.select().from(ticketCategories).where(eq(ticketCategories.guildId, guild.id));
      const settings = await getSettings(guild.id);
      const keys = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
      const priorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
      const lines = rows.map(row => {
        const key = Object.keys(keys).find(item => keys[item] === row.id) || row.id.slice(0, 8);
        const support = row.supportRoleId ? " • <@&" + row.supportRoleId + ">" : "";
        return (row.enabled ? "🟢 " : "⚪ ") + "`" + key + "` **" + row.name + "** (" + (priorities[key] || "normal") + ")" + support + " — " + row.description;
      });
      await interaction.reply({ content: lines.join("\n") || "No ticket departments are configured.", ephemeral: true });
      return true;
    }
    if (name === "ticket_panel") {
      const destination = interaction.options.getChannel("channel");
      const channel = await guild.channels.fetch(destination?.id ?? interaction.channelId).catch(() => null);
      if (!channel?.isTextBased() || !("send" in channel)) { await interaction.reply({ content: "Choose a text channel.", ephemeral: true }); return true; }
      const payload = await ticketSelectPayload(guild.id);
      if (!payload.components[0].components.length) { await interaction.reply({ content: "Create at least one ticket department first.", ephemeral: true }); return true; }
      const post = await (channel as TextChannel).send(payload);
      const settings = await getSettings(guild.id);
      settings.ticketPanelChannelId = channel.id;
      settings.ticketPanelMessageId = post.id;
      await saveSettings(guild.id, settings);
      await interaction.reply({ content: "Ticket panel published in <#" + channel.id + ">.", ephemeral: true });
      return true;
    }
    if (name.startsWith("selfrole_")) {
      const settings = await getSettings(guild.id);
      const categories = Array.isArray(settings.selfRoleCategories) ? settings.selfRoleCategories as SelfRoleCategory[] : [];
      const key = interaction.options.getString(name === "selfrole_role_add" || name === "selfrole_role_remove" ? "category_key" : "key", true).toLowerCase();
      if (name === "selfrole_category_add") {
        const label = interaction.options.getString("label", true);
        const placeholder = interaction.options.getString("placeholder") || "Choose the roles you want";
        const found = categories.find(c => c.key === key);
        if (found) Object.assign(found, { label, placeholder });
        else categories.push({ key, label, placeholder, roleIds: [] });
        settings.selfRoleCategories = categories;
        await saveSettings(guild.id, settings);
        await refreshRolePanel(guild);
        await interaction.reply({ content: "Self-role category saved.", ephemeral: true });
        return true;
      }
      if (name === "selfrole_category_remove") {
        settings.selfRoleCategories = categories.filter(c => c.key !== key);
        await saveSettings(guild.id, settings);
        await refreshRolePanel(guild);
        await interaction.reply({ content: "Category removed. Existing user roles were not changed.", ephemeral: true });
        return true;
      }
      const category = categories.find(c => c.key === key);
      const selectedRole = interaction.options.getRole("role", true);
      const role = await guild.roles.fetch(selectedRole.id).catch(() => null);
      if (!category) { await interaction.reply({ content: "Self-role category not found.", ephemeral: true }); return true; }
      if (!role) { await interaction.reply({ content: "That role no longer exists.", ephemeral: true }); return true; }
      if (name === "selfrole_role_add") {
        const blocked = [
          PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageRoles,
          PermissionFlagsBits.ManageChannels, PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers,
          PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ManageThreads,
          PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.MentionEveryone
        ];
        if (role.id === guild.id || role.managed || !role.editable || role.permissions.any(blocked)) {
          await interaction.reply({ content: "That role is protected, privileged, or above the bot's role hierarchy.", ephemeral: true }); return true;
        }
        if (!category.roleIds.includes(role.id)) category.roleIds.push(role.id);
      } else category.roleIds = category.roleIds.filter(id => id !== role.id);
      settings.selfRoleCategories = categories;
      await saveSettings(guild.id, settings);
      await refreshRolePanel(guild);
      await interaction.reply({ content: "Self-role menu updated for **" + category.label + "**.", ephemeral: true });
      return true;
    }
    if (name === "role_panel") {
      const settings = await getSettings(guild.id);
      const categories = Array.isArray(settings.selfRoleCategories) ? settings.selfRoleCategories as SelfRoleCategory[] : [];
      const options = buildRoleComponents(guild, categories);
      const destination = interaction.options.getChannel("channel");
      const channel = await guild.channels.fetch(destination?.id ?? interaction.channelId).catch(() => null);
      if (options.length < 2 || !channel?.isTextBased() || !("send" in channel)) {
        await interaction.reply({ content: "Create role categories and add valid roles before publishing.", ephemeral: true }); return true;
      }
      await publishRolePanel(guild, channel.id);
      await interaction.reply({ content: "Role menus published in <#" + channel.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "giveaway_create") {
      const prize = interaction.options.getString("prize", true);
      const duration = getDuration(interaction.options.getString("duration", true));
      const winnerCount = interaction.options.getInteger("winners") ?? 1;
      const channel = interaction.channel;
      if (!channel?.isTextBased() || !("send" in channel)) { await interaction.reply({ content: "Use this command in a text channel.", ephemeral: true }); return true; }
      const end = new Date(Date.now() + duration);
      const [row] = await db.insert(giveaways).values({
        guildId: guild.id, channelId: channel.id, prize, winnerCount, endsAt: end, createdBy: interaction.user.id
      }).returning({ id: giveaways.id });
      const button = new ButtonBuilder().setCustomId("1964:giveaway:join:" + row.id).setLabel("Join Giveaway").setEmoji("🎉").setStyle(ButtonStyle.Primary);
      const post = await (channel as TextChannel).send({
        embeds: [new EmbedBuilder().setColor(0xf1c40f).setTitle("🎉 Giveaway: " + prize)
          .setDescription("Click below to enter.\n**Winners:** " + winnerCount + "\n**Ends:** <t:" + Math.floor(end.getTime() / 1000) + ":R>")
          .setFooter({ text: "Giveaway ID: " + row.id })],
        components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)]
      });
      await db.update(giveaways).set({ messageId: post.id }).where(eq(giveaways.id, row.id));
      await interaction.reply({ content: "Giveaway created. ID: " + row.id, ephemeral: true });
      return true;
    }
    if (name === "giveaway_reroll") {
      const id = interaction.options.getString("giveaway_id", true);
      const [row] = await db.select().from(giveaways).where(and(eq(giveaways.id, id), eq(giveaways.guildId, guild.id), eq(giveaways.status, "ended"))).limit(1);
      if (!row) { await interaction.reply({ content: "Ended giveaway not found.", ephemeral: true }); return true; }
      await finishGiveaway(row, interaction.client, true);
      await interaction.reply({ content: "Giveaway reroll completed. Check the giveaway channel for the result.", ephemeral: true });
      return true;
    }
    if (name === "order_create") {
      const user = interaction.options.getUser("user", true);
      const product = interaction.options.getString("product", true);
      const notes = interaction.options.getString("notes") || "";
      const [order] = await db.insert(orders).values({ guildId: guild.id, userId: user.id, product, notes, createdBy: interaction.user.id }).returning({ id: orders.id });
      const settings = await getSettings(guild.id);
      const channelId = typeof settings.orderChannelId === "string" ? settings.orderChannelId : "";
      if (channelId) {
        const channel = await guild.channels.fetch(channelId).catch(() => null);
        if (channel?.isTextBased() && "send" in channel) await (channel as TextChannel).send({
          content: "New order " + order.id + " for <@" + user.id + ">: **" + product + "**",
          allowedMentions: { users: [user.id] }
        });
      }
      await interaction.reply({ content: "Order created: " + order.id + " for <@" + user.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "order_status") {
      const id = interaction.options.getString("order_id", true);
      const status = interaction.options.getString("status", true);
      const notes = interaction.options.getString("notes");
      const [order] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.guildId, guild.id))).limit(1);
      if (!order) { await interaction.reply({ content: "Order not found.", ephemeral: true }); return true; }
      await db.update(orders).set({ status, ...(notes !== null ? { notes } : {}), updatedAt: new Date() }).where(eq(orders.id, order.id));
      await interaction.reply({ content: "Order updated to **" + status + "**.", ephemeral: true });
      return true;
    }
    if (name === "customer_add") {
      const user = interaction.options.getUser("user", true);
      const member = await guild.members.fetch(user.id);
      let role = guild.roles.cache.find(r => r.name === "Verified Customer");
      if (!role) role = await guild.roles.create({ name: "Verified Customer", reason: "1964 verified customer" });
      if (!role.editable || role.managed || role.permissions.has(PermissionFlagsBits.Administrator)) throw new Error("The bot cannot safely assign the Verified Customer role.");
      await member.roles.add(role, "Verified customer assignment by " + interaction.user.tag);
      const orderId = interaction.options.getString("order_id");
      if (orderId) {
        await db.update(orders).set({ status: "verified_customer", updatedAt: new Date() })
          .where(and(eq(orders.id, orderId), eq(orders.guildId, guild.id), eq(orders.userId, user.id)));
      }
      await interaction.reply({ content: "Verified Customer role assigned to <@" + user.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "warn") {
      const user = interaction.options.getUser("user", true);
      const reason = interaction.options.getString("reason", true);
      await logCase(guild.id, user.id, interaction.user.id, "warn", reason);
      await user.send("You received a warning in " + guild.name + ". Reason: " + reason).catch(() => undefined);
      await interaction.reply({ content: "Warning recorded for <@" + user.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "timeout") {
      const user = interaction.options.getUser("user", true);
      const minutes = interaction.options.getInteger("minutes", true);
      const reason = interaction.options.getString("reason", true);
      const target = await guild.members.fetch(user.id);
      const actor = await guild.members.fetch(interaction.user.id);
      if (target.id === guild.ownerId || (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(target.roles.highest) <= 0)) throw new Error("Your highest role must be above the target member.");
      await target.timeout(minutes * 60_000, reason);
      await logCase(guild.id, user.id, interaction.user.id, "timeout", reason);
      await interaction.reply({ content: "<@" + user.id + "> timed out for " + minutes + " minute(s).", ephemeral: true });
      return true;
    }
    if (name === "purge") {
      const amount = interaction.options.getInteger("amount", true);
      const channel = interaction.channel;
      if (!channel || !("bulkDelete" in channel)) { await interaction.reply({ content: "Use this command in a text channel.", ephemeral: true }); return true; }
      await interaction.deferReply({ ephemeral: true });
      const result = await channel.bulkDelete(amount, true);
      await interaction.editReply("Deleted " + result.size + " recent message(s). Messages older than 14 days are skipped by Discord.");
      return true;
    }
    if (name.startsWith("ticket_") && name !== "ticket_setup" && name !== "ticket_option_add" && name !== "ticket_option_remove" && name !== "ticket_options" && name !== "ticket_panel") {
      const [ticket] = await db.select().from(tickets).where(and(eq(tickets.guildId, guild.id), eq(tickets.channelId, interaction.channelId), eq(tickets.status, "open"))).limit(1);
      if (!ticket) { await interaction.reply({ content: "This channel is not an open 1964 ticket.", ephemeral: true }); return true; }
      const channel = interaction.channel;
      if (name === "ticket_rename") {
        const newName = interaction.options.getString("name", true).toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 90);
        if (!channel || !("setName" in channel)) throw new Error("Ticket channel cannot be renamed.");
        await channel.setName(newName);
        await interaction.reply({ content: "Ticket renamed to **" + newName + "**.", ephemeral: true });
        return true;
      }
      if (name === "ticket_add_user" || name === "ticket_remove_user") {
        const user = interaction.options.getUser("user", true);
        if (!channel || !("permissionOverwrites" in channel)) throw new Error("Ticket channel unavailable.");
        await channel.permissionOverwrites.edit(user.id, name === "ticket_add_user"
          ? { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }
          : { ViewChannel: null, SendMessages: null, ReadMessageHistory: null });
        await interaction.reply({ content: (name === "ticket_add_user" ? "Added " : "Removed ") + "<@" + user.id + "> " + (name === "ticket_add_user" ? "to" : "from") + " this ticket.", ephemeral: true });
        return true;
      }
      const batch = channel?.isTextBased() && "messages" in channel ? await channel.messages.fetch({ limit: 60 }) : null;
      const conversation = batch ? [...batch.values()].reverse().map(m => "[" + m.createdAt.toISOString() + "] " + m.author.username + ": " + (m.content || "[attachment/embed]")).join("\n") : "";
      const [guildConfig] = await db.select().from(guildSettings).where(eq(guildSettings.guildId, guild.id)).limit(1);
      if (guildConfig?.aiEnabled && (process.env.AI_API_KEY || process.env.OPENAI_API_KEY)) {
        try {
          const assist = await generateTicketAssist(name === "ticket_ai_reply" ? "reply" : "summary", conversation);
          await interaction.reply({ content: (name === "ticket_ai_reply" ? "**Suggested customer reply**\n" : "**AI ticket summary**\n") + assist.slice(0, 1800), ephemeral: true });
        } catch {
          await interaction.reply({ content: "AI ticket assistance is unavailable. Enable the AI module and check AI_API_KEY.\n\n" + conversation.slice(0, 1200), ephemeral: true });
        }
      } else {
        await interaction.reply({ content: (name === "ticket_ai_reply" ? "**Ticket conversation**\n" : "**Ticket summary (recent messages)**\n") + (conversation.slice(0, 1700) || "No messages found.") +
          "\n\nAI ticket assistance is optional. Enable the AI module and configure AI_API_KEY to generate drafts.", ephemeral: true });
      }
      return true;
    }
    if (name === "backup_create") {
      await interaction.deferReply({ ephemeral: true });
      const [channels, roles] = await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
      const backup = {
        guildId: guild.id, guildName: guild.name, createdAt: new Date().toISOString(),
        channels: [...channels.values()].filter((channel): channel is NonNullable<typeof channel> => channel !== null)
          .map(channel => ({ id: channel.id, name: channel.name, type: channel.type, parentId: "parentId" in channel ? channel.parentId : null })),
        roles: [...roles.values()].filter((role): role is NonNullable<typeof role> => role !== null)
          .map(role => ({ id: role.id, name: role.name, color: role.hexColor, permissions: role.permissions.bitfield.toString(), position: role.position }))
      };
      await interaction.editReply({
        content: "Metadata backup created. This export does not contain message history, channel overwrites, integrations, or a one-click restore.",
        files: [new AttachmentBuilder(Buffer.from(JSON.stringify(backup, null, 2), "utf8"), { name: "1964-server-backup.json" })]
      });
      return true;
    }
    if (name === "welcome_setup") {
      const channel = interaction.options.getChannel("channel", true);
      const message = interaction.options.getString("message", true);
      const bannerUrl = interaction.options.getString("banner_url") || "";
      if (bannerUrl && !/^https:\/\//i.test(bannerUrl)) throw new Error("Banner URL must use HTTPS.");
      const settings = await getSettings(guild.id);
      Object.assign(settings, { welcomeMessage: message, welcomeBannerUrl: bannerUrl });
      await saveSettings(guild.id, settings, { welcomeChannelId: channel.id });
      await interaction.reply({ content: "Welcome message configured in <#" + channel.id + ">.", ephemeral: true });
      return true;
    }
    if (name === "welcome_test") {
      const config = await guildConfig(guild.id);
      if (!config?.welcomeChannelId) { await interaction.reply({ content: "Configure a welcome channel first.", ephemeral: true }); return true; }
      const channel = await guild.channels.fetch(config.welcomeChannelId).catch(() => null);
      if (!channel?.isTextBased() || !("send" in channel)) { await interaction.reply({ content: "Welcome channel unavailable.", ephemeral: true }); return true; }
      const settings = (config.settings ?? {}) as Settings;
      const text = String(settings.welcomeMessage || "Welcome {member} to {server}!")
        .replaceAll("{member}", "<@" + interaction.user.id + ">").replaceAll("{user}", interaction.user.username)
        .replaceAll("{server}", guild.name).replaceAll("{memberCount}", String(guild.memberCount));
      const embed = new EmbedBuilder().setColor(0x5865f2).setDescription(text);
      if (typeof settings.welcomeBannerUrl === "string" && /^https:\/\//i.test(settings.welcomeBannerUrl)) embed.setImage(settings.welcomeBannerUrl);
      await (channel as TextChannel).send({ embeds: [embed], allowedMentions: { users: [interaction.user.id] } });
      await interaction.reply({ content: "Welcome preview sent.", ephemeral: true });
      return true;
    }
    if (name === "set_chat_channel") {
      const channel = interaction.options.getChannel("channel", true);
      const settings = await getSettings(guild.id);
      settings.botChatChannelId = channel.id;
      settings.aiChatEnabled = true;
      await saveSettings(guild.id, settings, { aiEnabled: true });
      await interaction.reply({ content: "AI chat channel configured. Add AI_API_KEY, AI_BASE_URL and AI_MODEL to enable generated answers.", ephemeral: true });
      return true;
    }
    if (name === "ai_context_channels") {
      const settings = await getSettings(guild.id);
      for (const key of ["memory", "instructions", "knowledge"] as const) {
        const channel = interaction.options.getChannel(key);
        if (channel) settings["ai" + key[0].toUpperCase() + key.slice(1) + "ChannelId"] = channel.id;
      }
      await saveSettings(guild.id, settings);
      await interaction.reply({ content: "AI context channel settings saved.", ephemeral: true });
      return true;
    }
    if (name === "trap") {
      const settings = await getSettings(guild.id);
      const traps = (settings.trapChannels && typeof settings.trapChannels === "object" ? settings.trapChannels : {}) as Record<string, number>;
      const sub = interaction.options.getSubcommand();
      if (sub === "set" || sub === "duration") {
        const channel = interaction.options.getChannel("channel", true);
        const minutes = interaction.options.getInteger("minutes", true);
        traps[channel.id] = minutes;
        settings.trapChannels = traps;
        await saveSettings(guild.id, settings);
        await interaction.reply({ content: "Trap channel <#" + channel.id + "> set to " + minutes + " minute(s).", ephemeral: true });
      } else if (sub === "unset") {
        const channel = interaction.options.getChannel("channel", true);
        delete traps[channel.id];
        settings.trapChannels = traps;
        await saveSettings(guild.id, settings);
        await interaction.reply({ content: "Trap disabled for <#" + channel.id + ">.", ephemeral: true });
      } else if (sub === "immune") {
        const role = interaction.options.getRole("role", true);
        const ids = Array.isArray(settings.trapImmuneRoleIds) ? settings.trapImmuneRoleIds as string[] : [];
        settings.trapImmuneRoleIds = ids.includes(role.id) ? ids.filter(id => id !== role.id) : [...ids, role.id];
        await saveSettings(guild.id, settings);
        await interaction.reply({ content: "Trap immunity toggled for **" + role.name + "**.", ephemeral: true });
      } else {
        await interaction.reply({ content: "**Trap channels**\n" + (Object.entries(traps).map(([id, min]) => "<#" + id + "> — " + min + " minute(s)").join("\n") || "None") +
          "\n**Immune roles**\n" + ((Array.isArray(settings.trapImmuneRoleIds) ? settings.trapImmuneRoleIds as string[] : []).map(id => "<@&" + id + ">").join(", ") || "None"), ephemeral: true });
      }
      return true;
    }
    if (name === "lock") {
      const sub = interaction.options.getSubcommand();
      if (sub === "channel" || sub === "unlock") {
        const channel = interaction.channel;
        if (!channel || !("permissionOverwrites" in channel)) throw new Error("Use this in a server text channel.");
        await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: sub === "channel" ? false : null });
        await interaction.reply({ content: sub === "channel" ? "🔒 Channel locked." : "🔓 Channel unlocked.", ephemeral: true });
      } else {
        const action = sub === "lockdown" ? "lock" : "unlock";
        const confirm = new ButtonBuilder().setCustomId("1964:manager-lock:" + action + ":" + guild.id + ":" + interaction.user.id)
          .setLabel(sub === "lockdown" ? "Confirm lockdown" : "Confirm unlock all").setStyle(ButtonStyle.Danger);
        const cancel = new ButtonBuilder().setCustomId("1964:manager-lock:cancel").setLabel("Cancel").setStyle(ButtonStyle.Secondary);
        await interaction.reply({ content: sub === "lockdown"
          ? "This will block @everyone from sending messages in every text channel. Confirm to proceed."
          : "This removes the @everyone Send Messages override in every text channel. Confirm to proceed.",
          components: [new ActionRowBuilder<ButtonBuilder>().addComponents(confirm, cancel)], ephemeral: true });
      }
      return true;
    }
    if (name === "announce") {
      const targetOption = interaction.options.getChannel("channel", true);
      const channel = await guild.channels.fetch(targetOption.id).catch(() => null);
      const message = interaction.options.getString("message", true);
      if (!channel?.isTextBased() || !("send" in channel)) throw new Error("Choose a text channel.");
      await (channel as TextChannel).send({
        embeds: [new EmbedBuilder().setColor(0x5865f2).setDescription(message).setFooter({ text: "Announcement by " + interaction.user.tag }).setTimestamp()],
        allowedMentions: { parse: [] }
      });
      await interaction.reply({ content: "Announcement published in <#" + channel.id + ">.", ephemeral: true });
      return true;
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const response = { content: message.slice(0, 1900), ephemeral: true };
    if (interaction.replied || interaction.deferred) await interaction.followUp(response).catch(() => undefined);
    else await interaction.reply(response).catch(() => undefined);
    return true;
  }
}

export function registerManagerInteractions(client: Client): void {
  client.on(Events.InteractionCreate, async interaction => {
    try {
      if (interaction.isStringSelectMenu() && interaction.customId === "1964:manager-ticket:select") {
        if (!interaction.guild || !interaction.guildId) { await interaction.reply({ content: "Use this menu in a server.", ephemeral: true }); return; }
        const [category] = await getDb().select().from(ticketCategories).where(and(
          eq(ticketCategories.id, interaction.values[0]), eq(ticketCategories.guildId, interaction.guildId), eq(ticketCategories.enabled, true)
        )).limit(1);
        if (!category) { await interaction.reply({ content: "Ticket department unavailable.", ephemeral: true }); return; }
        const settings = await getSettings(interaction.guildId);
        const keyMap = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
        const questionMap = (settings.ticketQuestions && typeof settings.ticketQuestions === "object" ? settings.ticketQuestions : {}) as TicketQuestionMap;
        const key = Object.keys(keyMap).find(k => keyMap[k] === category.id);
        const questions = (key && questionMap[key] ? questionMap[key] : []).slice(0, 3);
        const modal = new ModalBuilder().setCustomId("1964:manager-ticket:submit:" + category.id).setTitle(("Ticket: " + category.name).slice(0, 45));
        modal.addComponents(
          new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("subject").setLabel("Short subject").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100)),
          new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("details").setLabel("Describe your request").setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1500))
        );
        for (let i = 0; i < questions.length; i++) {
          modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(
            new TextInputBuilder().setCustomId("question_" + i).setLabel(questions[i].slice(0, 45)).setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(200)
          ));
        }
        await interaction.showModal(modal);
        return;
      }
      if (interaction.isModalSubmit() && interaction.customId.startsWith("1964:manager-ticket:submit:")) {
        if (!interaction.guild || !interaction.guildId) { await interaction.reply({ content: "Use this form in a server.", ephemeral: true }); return; }
        const categoryId = interaction.customId.split(":").at(-1) || "";
        const [existing] = await getDb().select().from(tickets).where(and(
          eq(tickets.guildId, interaction.guildId), eq(tickets.ownerUserId, interaction.user.id),
          eq(tickets.categoryId, categoryId), eq(tickets.status, "open")
        )).limit(1);
        if (existing?.channelId) { await interaction.reply({ content: "You already have an open ticket: <#" + existing.channelId + ">.", ephemeral: true }); return; }
        const [category] = await getDb().select().from(ticketCategories).where(and(
          eq(ticketCategories.id, categoryId), eq(ticketCategories.guildId, interaction.guildId), eq(ticketCategories.enabled, true)
        )).limit(1);
        if (!category) { await interaction.reply({ content: "This ticket department is no longer active.", ephemeral: true }); return; }
        await interaction.deferReply({ ephemeral: true });
        const settings = await getSettings(interaction.guildId);
        const keyMap = (settings.ticketOptionKeys && typeof settings.ticketOptionKeys === "object" ? settings.ticketOptionKeys : {}) as Record<string, string>;
        const questionMap = (settings.ticketQuestions && typeof settings.ticketQuestions === "object" ? settings.ticketQuestions : {}) as TicketQuestionMap;
        const categoryKey = Object.keys(keyMap).find(key => keyMap[key] === category.id);
        const configuredQuestions = (categoryKey && questionMap[categoryKey] ? questionMap[categoryKey] : []).slice(0, 3);
        const supportRoleId = category.supportRoleId || (typeof settings.ticketSupportRoleId === "string" ? settings.ticketSupportRoleId : null);
        const parentCategory = category.categoryChannelId || (typeof settings.ticketCategoryId === "string" ? settings.ticketCategoryId : undefined);
        const channel = await interaction.guild.channels.create({
          name: ("ticket-" + category.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + interaction.user.username.toLowerCase().replace(/[^a-z0-9]+/g, "-")).slice(0, 95),
          type: ChannelType.GuildText, parent: parentCategory,
          permissionOverwrites: [
            { id: interaction.guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
            { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
            { id: interaction.client.user!.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
            ...(supportRoleId ? [{ id: supportRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : [])
          ],
          reason: "Ticket opened by " + interaction.user.tag
        });
        const subject = interaction.fields.getTextInputValue("subject");
        const priorities = (settings.ticketPriorities && typeof settings.ticketPriorities === "object" ? settings.ticketPriorities : {}) as Record<string, string>;
        const priority = categoryKey && priorities[categoryKey] ? priorities[categoryKey] : "normal";
        const [ticket] = await getDb().insert(tickets).values({
          guildId: interaction.guildId, channelId: channel.id, ownerUserId: interaction.user.id,
          categoryId: category.id, status: "open", subject, priority
        }).returning({ id: tickets.id });
        const answerLines = ["**Subject:** " + subject, "**Details:** " + interaction.fields.getTextInputValue("details")];
        for (let i = 0; i < configuredQuestions.length; i++) {
          const answer = interaction.fields.getTextInputValue("question_" + i).trim();
          if (answer) answerLines.push("**" + configuredQuestions[i] + ":** " + answer);
        }
        const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId("1964:manager-ticket:claim:" + ticket.id).setLabel("Claim").setEmoji("🙋").setStyle(ButtonStyle.Success),
          new ButtonBuilder().setCustomId("1964:manager-ticket:waiting:" + ticket.id).setLabel("Waiting").setEmoji("⏳").setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId("1964:manager-ticket:resolved:" + ticket.id).setLabel("Resolved").setEmoji("✅").setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId("1964:manager-ticket:close:" + ticket.id).setLabel("Close").setEmoji("🔒").setStyle(ButtonStyle.Danger)
        );
        await channel.send({
          content: ["Welcome <@" + interaction.user.id + ">.", "**Department:** " + category.name + " • Priority: **" + priority.toUpperCase() + "**",
            supportRoleId ? "<@&" + supportRoleId + "> a new ticket needs attention." : "The support team will reply shortly.",
            category.description, answerLines.join("\n"), "Ticket reference: " + ticket.id].join("\n\n"),
          components: [controls], allowedMentions: { users: [interaction.user.id], roles: supportRoleId ? [supportRoleId] : [] }
        });
        await getDb().insert(auditLogs).values({ guildId: interaction.guildId, actorUserId: interaction.user.id, action: "ticket.created", targetId: channel.id, metadata: { ticketId: ticket.id, categoryId: category.id } });
        await interaction.editReply("Your private ticket is ready: <#" + channel.id + ">.");
        return;
      }
      if (interaction.isButton() && interaction.customId.startsWith("1964:manager-ticket:")) {
        const parts = interaction.customId.split(":");
        const action = parts[2];
        const ticketId = parts[3] || "";
        const [ticket] = await getDb().select().from(tickets).where(and(
          eq(tickets.id, ticketId), eq(tickets.guildId, interaction.guildId || "")
        )).limit(1);
        if (!ticket || !interaction.guild) { await interaction.reply({ content: "Ticket not found.", ephemeral: true }); return; }
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const settings = await getSettings(interaction.guildId || "");
        const supportId = typeof settings.ticketSupportRoleId === "string" ? settings.ticketSupportRoleId : "";
        const support = managerStaff(member) || Boolean(supportId && member.roles.cache.has(supportId));
        if (action === "close") { await closeManagerTicket(interaction, ticketId, client); return; }
        if (!support) { await interaction.reply({ content: "Only support staff can change ticket status.", ephemeral: true }); return; }
        if (action === "claim") {
          await getDb().update(tickets).set({ status: "claimed", claimedBy: interaction.user.id }).where(eq(tickets.id, ticketId));
          await interaction.reply({ content: "Ticket claimed by <@" + interaction.user.id + ">.", ephemeral: true });
        } else if (action === "waiting" || action === "resolved") {
          await getDb().update(tickets).set({ status: action }).where(eq(tickets.id, ticketId));
          await interaction.reply({ content: "Ticket status changed to **" + action + "**.", ephemeral: true });
        }
        return;
      }
      if (interaction.isButton() && interaction.customId.startsWith("1964:giveaway:join:")) {
        const id = interaction.customId.slice("1964:giveaway:join:".length);
        const [row] = await getDb().select().from(giveaways).where(and(eq(giveaways.id, id), eq(giveaways.guildId, interaction.guildId || ""), eq(giveaways.status, "active"))).limit(1);
        if (!row || row.endsAt.getTime() <= Date.now()) { await interaction.reply({ content: "This giveaway has ended.", ephemeral: true }); return; }
        await getDb().insert(giveawayEntries).values({ giveawayId: id, userId: interaction.user.id }).onConflictDoNothing();
        await interaction.reply({ content: "Your giveaway entry is recorded. Good luck!", ephemeral: true });
        return;
      }
      if (interaction.isStringSelectMenu() && interaction.customId.startsWith("1964:manager-role:")) {
        if (!interaction.guild) { await interaction.reply({ content: "Use this menu in a server.", ephemeral: true }); return; }
        const key = interaction.customId.slice("1964:manager-role:".length);
        const settings = await getSettings(interaction.guild.id);
        const categories = Array.isArray(settings.selfRoleCategories) ? settings.selfRoleCategories as SelfRoleCategory[] : [];
        const category = categories.find(item => item.key === key);
        if (!category) { await interaction.reply({ content: "Role menu is no longer active.", ephemeral: true }); return; }
        await interaction.deferReply({ ephemeral: true });
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const selected = new Set(interaction.values);
        const changes: string[] = [];
        for (const id of category.roleIds) {
          const role = await interaction.guild.roles.fetch(id).catch(() => null);
          const blocked = [
            PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild, PermissionFlagsBits.ManageRoles,
            PermissionFlagsBits.ManageChannels, PermissionFlagsBits.BanMembers, PermissionFlagsBits.KickMembers,
            PermissionFlagsBits.ManageWebhooks, PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ManageThreads,
            PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.MentionEveryone
          ];
          if (!role || role.managed || role.id === interaction.guild.id || !role.editable || role.permissions.any(blocked)) continue;
          if (selected.has(id) && !member.roles.cache.has(id)) { await member.roles.add(role); changes.push("+" + role.name); }
          else if (!selected.has(id) && member.roles.cache.has(id)) { await member.roles.remove(role); changes.push("-" + role.name); }
        }
        await interaction.editReply(changes.length ? "Updated roles: " + changes.join(", ") : "Your role choices are unchanged.");
        return;
      }
      if (interaction.isButton() && interaction.customId === "1964:manager-verify") {
        if (!interaction.guild) { await interaction.reply({ content: "Use verification inside a server.", ephemeral: true }); return; }
        const settings = await getSettings(interaction.guild.id);
        const member = await interaction.guild.members.fetch(interaction.user.id);
        const memberRoleId = typeof settings.memberRoleId === "string" ? settings.memberRoleId : "";
        const unverifiedRoleId = typeof settings.unverifiedRoleId === "string" ? settings.unverifiedRoleId : "";
        const memberRole = memberRoleId ? await interaction.guild.roles.fetch(memberRoleId).catch(() => null) : null;
        const unverifiedRole = unverifiedRoleId ? await interaction.guild.roles.fetch(unverifiedRoleId).catch(() => null) : null;
        if (memberRole && (memberRole.managed || !memberRole.editable || memberRole.permissions.has(PermissionFlagsBits.Administrator))) {
          await interaction.reply({ content: "The Member role is not safely assignable. Contact a server administrator.", ephemeral: true }); return;
        }
        if (unverifiedRole && member.roles.cache.has(unverifiedRole.id)) await member.roles.remove(unverifiedRole, "1964 member verification");
        if (memberRole && !member.roles.cache.has(memberRole.id)) await member.roles.add(memberRole, "1964 member verification");
        await interaction.reply({ content: "✅ You are verified. Welcome to the community!", ephemeral: true });
        return;
      }
      if (interaction.isButton() && interaction.customId.startsWith("1964:manager-lock:")) {
        const parts = interaction.customId.split(":");
        const action = parts[2];
        if (action === "cancel") { await interaction.update({ content: "Cancelled.", components: [] }); return; }
        if (!interaction.guild || parts[3] !== interaction.guild.id || parts[4] !== interaction.user.id) {
          await interaction.reply({ content: "Only the administrator who requested this change can confirm it.", ephemeral: true }); return;
        }
        const member = await interaction.guild.members.fetch(interaction.user.id);
        if (!member.permissions.has(PermissionFlagsBits.Administrator) && !member.permissions.has(PermissionFlagsBits.ManageChannels)) {
          await interaction.reply({ content: "You no longer have permission to do this.", ephemeral: true }); return;
        }
        await interaction.update({ content: "Applying the confirmed change to text channels…", components: [] });
        const channels = await interaction.guild.channels.fetch();
        let changed = 0;
        for (const channel of channels.values()) {
          if (!channel || channel.type !== ChannelType.GuildText) continue;
          await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: action === "lock" ? false : null }).then(() => changed++).catch(() => undefined);
        }
        await interaction.followUp({ content: (action === "lock" ? "Server lockdown" : "Server unlock") + " applied to " + changed + " text channel(s).", ephemeral: true });
      }
    } catch (error) {
      console.error("[manager-features] interaction failed", error);
      const response = { content: "That action failed. Check permissions and try again.", ephemeral: true };
      if (interaction.isRepliable()) {
        if (interaction.replied || interaction.deferred) await interaction.followUp(response).catch(() => undefined);
        else await interaction.reply(response).catch(() => undefined);
      }
    }
  });
}

export function registerManagerMessageEvents(client: Client): void {
  client.on(Events.MessageCreate, async (message: Message) => {
    if (!message.guild || message.author.bot || !message.content) return;
    try {
      const config = await guildConfig(message.guild.id);
      const settings = (config?.settings ?? {}) as Settings;
      const member = message.member;
      if (member && managerStaff(member)) return;
      const traps = settings.trapChannels && typeof settings.trapChannels === "object" ? settings.trapChannels as Record<string, number> : {};
      const immune = Array.isArray(settings.trapImmuneRoleIds) ? settings.trapImmuneRoleIds as string[] : [];
      if (member && traps[message.channel.id] && !member.roles.cache.some(role => immune.includes(role.id))) {
        const minutes = Math.max(1, Math.min(60, Number(traps[message.channel.id]) || 1));
        await member.timeout(minutes * 60_000, "1964 configured trap channel");
        await logCase(message.guild.id, member.id, client.user?.id || "1964", "trap_timeout", "Posted in configured trap channel");
        await message.reply({ content: "You have been timed out for posting in this restricted channel.", allowedMentions: { parse: [] } }).catch(() => undefined);
        return;
      }
      if (!config?.automodEnabled) return;
      const content = message.content.toLowerCase();
      const configuredBanned = Array.isArray(settings.bannedWords) ? settings.bannedWords as string[] : [];
      const blockedTerms = [...new Set(configuredBanned.filter(term => typeof term === "string" && term.trim().length > 0))];
      const hasBlocked = blockedTerms.some(term => content.includes(term.toLowerCase()));
      const blockedInvites = settings.blockedInvites === true && /discord\.gg\/|discord\.com\/invite\//i.test(content);
      const mentionLimit = Math.max(1, Math.min(30, Number(settings.maxMentionsPerMessage) || 6));
      const massMention = message.mentions.users.size + message.mentions.roles.size >= mentionLimit;
      const key = message.guild.id + ":" + message.author.id;
      const now = Date.now();
      const window = (spamWindows.get(key) || []).filter(time => now - time <= 10_000);
      window.push(now);
      spamWindows.set(key, window);
      if (spamWindows.size > 10_000) {
        for (const [windowKey, values] of spamWindows) {
          if (!values.length || now - values[values.length - 1] > 60_000) spamWindows.delete(windowKey);
        }
      }
      const maxMessages = Math.max(2, Math.min(30, Number(settings.maxMessagesPer10Seconds) || 7));
      const spam = window.length > maxMessages;
      const reason = hasBlocked ? "banned word/link" : blockedInvites ? "Discord invites are not allowed" : massMention ? "mass mention" : spam ? "spam detected" : "";
      if (!reason) return;
      if (message.deletable) await message.delete().catch(() => undefined);
      if (member && (massMention || spam)) await member.timeout(5 * 60_000, reason).catch(() => undefined);
      await logCase(message.guild.id, message.author.id, client.user?.id || "1964", "automod", reason);
      if (config.logChannelId) {
        const log = await message.guild.channels.fetch(config.logChannelId).catch(() => null);
        if (log?.isTextBased() && "send" in log) await (log as TextChannel).send("AutoMod action: <@" + message.author.id + "> — " + reason + " in <#" + message.channel.id + ">").catch(() => undefined);
      }
    } catch (error) {
      console.error("[manager-automod] message processing failed", error);
    }
  });
}

export function startManagerJobs(client: Client): () => void {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const active = await getDb().select().from(giveaways).where(eq(giveaways.status, "active"));
      for (const row of active) {
        if (row.endsAt.getTime() <= Date.now()) {
          await finishGiveaway(row, client).catch(error => console.error("[giveaway] finalization failed", error));
        }
      }
    } catch (error) {
      console.error("[manager-jobs] giveaway poll failed", error);
    } finally { busy = false; }
  }, 60_000);
  return () => clearInterval(timer);
}
