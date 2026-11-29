import { Events, type Client, type Message, type TextChannel } from "discord.js";
import { getDb, guildSettings, customCommands } from "@1964/database";
import { eq, sql } from "drizzle-orm";

type GuildConfig = { blockedTerms?: string[]; xpPerMessage?: number };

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

      if (config.automodEnabled && message.content) {
        const settings = (config.settings ?? {}) as GuildConfig;
        const blocked = (settings.blockedTerms ?? [])
          .filter(term => typeof term === "string" && term.trim().length > 0)
          .find(term => message.content.toLowerCase().includes(term.toLowerCase()));
        if (blocked && message.member?.permissions.has("ManageMessages") !== true) {
          if (message.deletable) await message.delete();
          if (config.logChannelId) {
            const log = await message.guild.channels.fetch(config.logChannelId).catch(() => null);
            if (log?.isTextBased() && "send" in log) {
              await (log as TextChannel).send({content:`AutoMod removed a message from <@${message.author.id}> (blocked term matched).`}).catch(() => undefined);
            }
          }
          return;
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
