import { Events, PermissionFlagsBits, type Client, type Message, type TextChannel } from "discord.js";
import { getDb, guildSettings, customCommands, autoResponses } from "@1964/database";
import { and, eq, sql } from "drizzle-orm";

type GuildConfig = { blockedTerms?: string[]; xpPerMessage?: number };
const responseCooldowns = new Map<string, number>();

function responseText(template: string, message: Message): string {
  return template
    .replaceAll("{user}", message.author.username)
    .replaceAll("{mention}", `<@${message.author.id}>`)
    .replaceAll("{server}", message.guild?.name ?? "this server")
    .replaceAll("{channel}", message.channel && "name" in message.channel ? String(message.channel.name) : "this channel")
    .slice(0, 1900);
}

function matchesTrigger(content: string, trigger: string, matchType: string): boolean {
  const text = content.trim().toLowerCase();
  const needle = trigger.trim().toLowerCase();
  if (!needle) return false;
  if (matchType === "exact") return text === needle;
  if (matchType === "starts_with") return text.startsWith(needle);
  return text.includes(needle);
}

export function registerMessageCreate(client: Client): void {
  client.on(Events.MessageCreate, async (message: Message) => {
    if (!message.guildId || message.author.bot || !message.inGuild()) return;
    try {
      const db = getDb();
      const [config] = await db.select().from(guildSettings).where(eq(guildSettings.guildId,message.guildId)).limit(1);
      if (!config) {
        await db.insert(guildSettings).values({guildId:message.guildId}).onConflictDoNothing();
        return;
      }

      // Dashboard blockedTerms remain in the original message pipeline so a
      // blocked message cannot trigger a customer auto-response.
      if (config.automodEnabled && message.content && !message.member?.permissions.has(PermissionFlagsBits.ManageMessages)) {
        const settings = (config.settings ?? {}) as GuildConfig;
        const terms = Array.isArray(settings.blockedTerms) ? settings.blockedTerms.filter(Boolean) : [];
        const matched = terms.find(term => message.content.toLowerCase().includes(term.toLowerCase()));
        if (matched) {
          if (message.deletable) await message.delete().catch(() => undefined);
          if (config.logChannelId) {
            const log = await message.guild.channels.fetch(config.logChannelId).catch(() => null);
            if (log?.isTextBased() && "send" in log) {
              await (log as TextChannel).send("AutoMod removed a blocked-term message from <@" + message.author.id + "> in <#" + message.channel.id + ">.")
                .catch(() => undefined);
            }
          }
          return;
        }
      }


      // Trigger-based customer replies are configured in the dashboard.
      // Only the most specific matching rule replies to one message.
      if (message.content && !message.content.startsWith(config.prefix || "!")) {
        const rules = await db.select().from(autoResponses).where(
          and(eq(autoResponses.guildId, message.guildId), eq(autoResponses.enabled, true))
        );
        const matching = rules
          .filter(rule => matchesTrigger(message.content, rule.trigger, rule.matchType))
          .sort((a, b) => b.trigger.length - a.trigger.length)[0];

        if (matching) {
          const cooldownKey = `${message.guildId}:${message.author.id}:${matching.id}`;
          const now = Date.now();
          const blockedUntil = responseCooldowns.get(cooldownKey) ?? 0;
          if (now >= blockedUntil) {
            responseCooldowns.set(cooldownKey, now + Math.max(0, matching.cooldownSeconds) * 1000);
            if (responseCooldowns.size > 10_000) {
              for (const [key, expiry] of responseCooldowns) {
                if (expiry < now) responseCooldowns.delete(key);
              }
            }
            await message.reply({
              content: responseText(matching.response, message),
              allowedMentions: { parse: [] }
            });
          }
        }
      }

      if (message.content && config.prefix && message.content.startsWith(config.prefix)) {
        const input = message.content.slice(config.prefix.length).trim();
        const name = input.split(/\s+/, 1)[0]?.toLowerCase() || "";
        if (name) {
          const [command] = await db.select().from(customCommands).where(
            sql`guild_id = ${message.guildId} AND name = ${name} AND enabled = true`
          ).limit(1);
          if (command) {
            const response = command.response
              .replaceAll("{user}", message.author.username)
              .replaceAll("{mention}", `<@${message.author.id}>`)
              .replaceAll("{server}", message.guild.name)
              .slice(0, 1900);
            await message.reply({ content: response, allowedMentions: { parse: [] } });
          }
        }
      }

      if (config.xpEnabled) {
        const settings = (config.settings ?? {}) as GuildConfig;
        const xp = Math.max(1,Math.min(50,Math.floor(settings.xpPerMessage ?? 10)));
        await db.execute(sql`
          INSERT INTO member_xp (guild_id,user_id,xp,level,last_message_at,updated_at)
          VALUES (${message.guildId},${message.author.id},${xp},0,now(),now())
          ON CONFLICT (guild_id,user_id)
          DO UPDATE SET xp=member_xp.xp+${xp},last_message_at=now(),updated_at=now()
          WHERE member_xp.last_message_at < now()-interval '60 seconds'
        `);
      }
    } catch (error) {
      console.error("[message] processing failed", error);
    }
  });
}
