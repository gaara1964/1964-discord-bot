import { Events, type Client } from "discord.js";
import { getDb, guildSettings } from "@1964/database";

export function registerGuildCreate(client: Client): void {
  client.on(Events.GuildCreate, async guild => {
    try {
      await getDb().insert(guildSettings).values({guildId:guild.id})
        .onConflictDoNothing({target:guildSettings.guildId});
      console.info(`[guild] joined ${guild.name} (${guild.id})`);
    } catch (error) {
      console.error("[guild] failed to initialise guild settings", error);
    }
  });
}
