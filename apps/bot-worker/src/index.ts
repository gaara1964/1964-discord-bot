import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { closeDb } from "@1964/database";
import { env, privilegedIntents } from "./env";
import { registerGuildCreate } from "./events/guildCreate";
import { registerInteractionCreate } from "./events/interactionCreate";
import { registerMessageCreate } from "./events/messageCreate";
import { registerGuildMemberEvents } from "./events/guildMembers";
import { startJobProcessor } from "./jobs/processor";

const intents: GatewayIntentBits[] = [GatewayIntentBits.Guilds,GatewayIntentBits.GuildMessages];
if (privilegedIntents.guildMembers) intents.push(GatewayIntentBits.GuildMembers);
if (privilegedIntents.messageContent) intents.push(GatewayIntentBits.MessageContent);

const client = new Client({
  intents,
  partials:[Partials.Channel,Partials.Message,Partials.GuildMember]
});

client.once(Events.ClientReady,readyClient => {
  console.info(`[ready] logged in as ${readyClient.user.tag}`);
  console.info(`[ready] serving ${readyClient.guilds.cache.size} guild(s)`);
});

registerGuildCreate(client);
registerInteractionCreate(client);
registerMessageCreate(client);
if(privilegedIntents.guildMembers) registerGuildMemberEvents(client);

const stopJobs = startJobProcessor(client);
let shuttingDown = false;
async function shutdown(signal:string):Promise<void> {
  if(shuttingDown) return;
  shuttingDown = true;
  console.info(`[shutdown] received ${signal}`);
  stopJobs();
  client.destroy();
  await closeDb().catch(error => console.error("[shutdown] database close failed",error));
  process.exit(0);
}
process.on("SIGINT",() => void shutdown("SIGINT"));
process.on("SIGTERM",() => void shutdown("SIGTERM"));

client.login(env.DISCORD_TOKEN).catch(async error => {
  console.error("[startup] Discord login failed",error);
  stopJobs();
  await closeDb().catch(() => undefined);
  process.exit(1);
});
