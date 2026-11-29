import { sql } from "drizzle-orm";
import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

export const guildSettings = pgTable("guild_settings", {
  guildId: text("guild_id").primaryKey(),
  prefix: text("prefix").notNull().default("!"),
  xpEnabled: boolean("xp_enabled").notNull().default(false),
  economyEnabled: boolean("economy_enabled").notNull().default(false),
  automodEnabled: boolean("automod_enabled").notNull().default(false),
  ticketsEnabled: boolean("tickets_enabled").notNull().default(false),
  aiEnabled: boolean("ai_enabled").notNull().default(false),
  welcomeChannelId: text("welcome_channel_id"),
  goodbyeChannelId: text("goodbye_channel_id"),
  logChannelId: text("log_channel_id"),
  settings: jsonb("settings").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
});


export const discordGuildCache = pgTable("discord_guild_cache", {
  userId: text("user_id").primaryKey(),
  guilds: jsonb("guilds").notNull().default(sql`'[]'::jsonb`),
  fetchedAt: timestamp("fetched_at", {withTimezone:true}).notNull().defaultNow(),
  retryAfter: timestamp("retry_after", {withTimezone:true})
});


export const mcpConnections = pgTable("mcp_connections", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  label: text("label").notNull(),
  tokenHash: text("token_hash").notNull(),
  toolsets: jsonb("toolsets").notNull().default(sql`'[]'::jsonb`),
  readOnly: boolean("read_only").notNull().default(true),
  allowDestructive: boolean("allow_destructive").notNull().default(false),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", {withTimezone:true}),
  expiresAt: timestamp("expires_at", {withTimezone:true}),
  revokedAt: timestamp("revoked_at", {withTimezone:true})
}, t => ({
  tokenHashUnique: uniqueIndex("mcp_connections_token_hash_unique").on(t.tokenHash),
  guildCreatedIndex: index("mcp_connections_guild_created_idx").on(t.guildId,t.createdAt)
}));

export const memberXp = pgTable("member_xp", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  xp: bigint("xp", {mode:"number"}).notNull().default(0),
  level: integer("level").notNull().default(0),
  lastMessageAt: timestamp("last_message_at", {withTimezone:true}).notNull().defaultNow(),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({memberUnique:uniqueIndex("member_xp_guild_user_unique").on(t.guildId,t.userId),guildXpIndex:index("member_xp_guild_xp_idx").on(t.guildId,t.xp)}));

export const economyAccounts = pgTable("economy_accounts", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  wallet: bigint("wallet", {mode:"number"}).notNull().default(0),
  bank: bigint("bank", {mode:"number"}).notNull().default(0),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({accountUnique:uniqueIndex("economy_accounts_guild_user_unique").on(t.guildId,t.userId)}));

export const economyTransactions = pgTable("economy_transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  transactionType: text("transaction_type").notNull(),
  amount: bigint("amount", {mode:"number"}).notNull(),
  balanceAfter: bigint("balance_after", {mode:"number"}),
  metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({ledgerIndex:index("economy_transactions_guild_user_created_idx").on(t.guildId,t.userId,t.createdAt)}));

export const moderationCases = pgTable("moderation_cases", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  targetUserId: text("target_user_id").notNull(),
  moderatorUserId: text("moderator_user_id").notNull(),
  action: text("action").notNull(),
  reason: text("reason"),
  expiresAt: timestamp("expires_at", {withTimezone:true}),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({guildCreatedIndex:index("moderation_cases_guild_created_idx").on(t.guildId,t.createdAt)}));

export const tickets = pgTable("tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id"),
  ownerUserId: text("owner_user_id").notNull(),
  categoryId: uuid("category_id"),
  status: text("status").notNull().default("open"),
  subject: text("subject"),
  claimedBy: text("claimed_by"),
  priority: text("priority").notNull().default("normal"),
  closeReason: text("close_reason"),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  closedAt: timestamp("closed_at", {withTimezone:true})
}, t => ({guildStatusIndex:index("tickets_guild_status_idx").on(t.guildId,t.status)}));

export const ticketTranscripts = pgTable("ticket_transcripts", {
  id: uuid("id").defaultRandom().primaryKey(),
  ticketId: uuid("ticket_id").notNull(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  transcript: text("transcript").notNull(),
  closedBy: text("closed_by").notNull(),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({ticketCreatedIndex:index("ticket_transcripts_ticket_created_idx").on(t.ticketId,t.createdAt)}));

export const giveaways = pgTable("giveaways", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  prize: text("prize").notNull(),
  winnerCount: integer("winner_count").notNull().default(1),
  endsAt: timestamp("ends_at", {withTimezone:true}).notNull(),
  status: text("status").notNull().default("active"),
  createdBy: text("created_by").notNull(),
  winners: jsonb("winners").notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  endedAt: timestamp("ended_at", {withTimezone:true})
}, t => ({activeEndsIndex:index("giveaways_active_ends_idx").on(t.status,t.endsAt)}));

export const giveawayEntries = pgTable("giveaway_entries", {
  giveawayId: uuid("giveaway_id").notNull(),
  userId: text("user_id").notNull(),
  joinedAt: timestamp("joined_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({entryUnique:uniqueIndex("giveaway_entries_giveaway_user_unique").on(t.giveawayId,t.userId)}));

export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  product: text("product").notNull(),
  status: text("status").notNull().default("pending"),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({guildUserCreatedIndex:index("orders_guild_user_created_idx").on(t.guildId,t.userId,t.createdAt)}));


export const ticketCategories = pgTable("ticket_categories", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  categoryChannelId: text("category_channel_id"),
  supportRoleId: text("support_role_id"),
  description: text("description").notNull().default(""),
  emoji: text("emoji").notNull().default("🎫"),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({
  guildNameUnique: uniqueIndex("ticket_categories_guild_name_unique").on(t.guildId,t.name),
  guildEnabledIndex: index("ticket_categories_guild_enabled_idx").on(t.guildId,t.enabled)
}));

export const rolePanels = pgTable("role_panels", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  channelId: text("channel_id").notNull(),
  messageId: text("message_id"),
  title: text("title").notNull(),
  description: text("description").notNull().default("Choose the roles you want."),
  options: jsonb("options").notNull().default(sql`'[]'::jsonb`),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({
  guildCreatedIndex: index("role_panels_guild_created_idx").on(t.guildId,t.createdAt),
  messageUnique: uniqueIndex("role_panels_message_unique").on(t.messageId)
}));

export const autoResponses = pgTable("auto_responses", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  trigger: text("trigger").notNull(),
  matchType: text("match_type").notNull().default("contains"),
  response: text("response").notNull(),
  cooldownSeconds: integer("cooldown_seconds").notNull().default(30),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({
  guildEnabledIndex: index("auto_responses_guild_enabled_idx").on(t.guildId,t.enabled)
}));

export const customCommands = pgTable("custom_commands", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  name: text("name").notNull(),
  response: text("response").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({commandUnique:uniqueIndex("custom_commands_guild_name_unique").on(t.guildId,t.name)}));

export const aiConversations = pgTable("ai_conversations", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  userId: text("user_id").notNull(),
  messages: jsonb("messages").notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({conversationIndex:index("ai_conversations_guild_user_idx").on(t.guildId,t.userId)}));

export const premiumEntitlements = pgTable("premium_entitlements", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id").notNull(),
  plan: text("plan").notNull().default("free"),
  status: text("status").notNull().default("inactive"),
  provider: text("provider"),
  providerReference: text("provider_reference"),
  startsAt: timestamp("starts_at", {withTimezone:true}),
  expiresAt: timestamp("expires_at", {withTimezone:true}),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({guildEntitlementUnique:uniqueIndex("premium_entitlements_guild_unique").on(t.guildId)}));

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  guildId: text("guild_id"),
  actorUserId: text("actor_user_id"),
  action: text("action").notNull(),
  targetId: text("target_id"),
  metadata: jsonb("metadata").notNull().default(sql`'{}'::jsonb`),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({guildCreatedIndex:index("audit_logs_guild_created_idx").on(t.guildId,t.createdAt)}));

export const jobs = pgTable("jobs", {
  id: uuid("id").defaultRandom().primaryKey(),
  queue: text("queue").notNull(),
  payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(8),
  availableAt: timestamp("available_at", {withTimezone:true}).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", {withTimezone:true}),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow()
}, t => ({pendingJobsIndex:index("jobs_pending_available_idx").on(t.status,t.availableAt)}));
