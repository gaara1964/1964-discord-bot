# Discord Developer Portal setup

1. Create or open the 1964 Discord application.
2. Add a Bot user. Store its token as Render's secret `DISCORD_TOKEN`.
3. Set the Application ID as `DISCORD_CLIENT_ID`.
4. Enable Guild Install and the `bot` and `applications.commands` OAuth scopes.
5. Grant only the permissions used by enabled features. Avoid Administrator for production.
6. Keep privileged intents off until needed:
   - Server Members Intent: join/leave welcome and goodbye messages.
   - Message Content Intent: reading message text for XP and blocked-term AutoMod.
7. Enable the relevant intent in the Developer Portal, then set the matching Render environment flag to `true`.
8. Do not configure an HTTP Interactions Endpoint URL; slash commands are delivered over the Gateway.

For development, set `DISCORD_GUILD_ID` and run `pnpm bot:register` to register in one test guild. Remove the variable when switching to global command registration.
