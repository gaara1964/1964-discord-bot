import { Events, type Client } from "discord.js";
import { handleCommand } from "../commands";
import { registerTicketInteractions } from "./ticketInteractions";

export function registerInteractionCreate(client: Client): void {
  registerTicketInteractions(client);
  client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;
    try {
      await handleCommand(interaction);
    } catch (error) {
      console.error(`[interaction] /${interaction.commandName} failed`, error);
      const response = { content: "Something went wrong while running that command.", ephemeral: true };
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp(response).catch(() => undefined);
      } else {
        await interaction.reply(response).catch(() => undefined);
      }
    }
  });
}
