import { Events, type Client, type GuildMember, type TextChannel } from "discord.js";
import { getDb, guildSettings } from "@1964/database";
import { eq } from "drizzle-orm";

export function registerGuildMemberEvents(client: Client): void {
  client.on(Events.GuildMemberAdd, async (member: GuildMember) => {
    try {
      const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId,member.guild.id)).limit(1);
      if (!config?.welcomeChannelId) return;
      const channel = await member.guild.channels.fetch(config.welcomeChannelId).catch(() => null);
      if (channel?.isTextBased() && "send" in channel) {
        await (channel as TextChannel).send({content:`Welcome ${member} to **${member.guild.name}**!`});
      }
    } catch (error) {
      console.error("[welcome] failed", error);
    }
  });

  client.on(Events.GuildMemberRemove, async (member: GuildMember) => {
    try {
      const [config] = await getDb().select().from(guildSettings).where(eq(guildSettings.guildId,member.guild.id)).limit(1);
      if (!config?.goodbyeChannelId) return;
      const channel = await member.guild.channels.fetch(config.goodbyeChannelId).catch(() => null);
      if (channel?.isTextBased() && "send" in channel) {
        await (channel as TextChannel).send({content:`**${member.user.username}** has left **${member.guild.name}**.`});
      }
    } catch (error) {
      console.error("[goodbye] failed", error);
    }
  });
}
