import path from "node:path";
import dotenv from "dotenv";
import { REST, Routes } from "discord.js";
import { commandDefinitions } from "./commands";

dotenv.config({path:path.resolve(process.cwd(),"../../.env")});
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const guildId = process.env.DISCORD_GUILD_ID;
if(!token || !clientId) throw new Error("DISCORD_TOKEN and DISCORD_CLIENT_ID are required.");

const rest = new REST({version:"10"}).setToken(token);
const endpoint = guildId ? Routes.applicationGuildCommands(clientId,guildId) : Routes.applicationCommands(clientId);
await rest.put(endpoint,{body:commandDefinitions});
console.info(`Registered ${commandDefinitions.length} commands ${guildId ? `for guild ${guildId}` : "globally"}.`);
