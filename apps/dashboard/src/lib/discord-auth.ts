import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb, guildSettings, discordGuildCache } from "@1964/database";

const SESSION_COOKIE = "1964_session";
const STATE_COOKIE = "1964_oauth_state";
const DISCORD_API = "https://discord.com/api/v10";
const GUILD_PERMISSION_CACHE_MS = 5 * 60_000;

class GuildVerificationError extends Error {}

export type DiscordSession = {
  userId: string;
  username: string;
  globalName: string | null;
  avatar: string | null;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  // A short-lived encrypted-session cache prevents every dashboard API route
  // from re-fetching the same Discord guild list during one panel load.
  managedGuilds?: ManagedGuild[];
  managedGuildsFetchedAt?: number;
};

export type ManagedGuild = {
  id: string;
  name: string;
  icon: string | null;
  owner: boolean;
  permissions: string;
};

function getSessionKey(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be configured with at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}

function seal(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getSessionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

function unseal<T>(value: string): T | null {
  try {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", getSessionKey(), bytes.subarray(0, 12));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    return JSON.parse(plaintext) as T;
  } catch { return null; }
}

export function getDiscordRedirectUri(): string {
  return process.env.DISCORD_REDIRECT_URI ||
    `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/discord/callback`;
}

export function newOAuthState(): string { return randomBytes(32).toString("hex"); }

export async function setOAuthState(state: string): Promise<void> {
  const store = await cookies();
  store.set(STATE_COOKIE, state, { httpOnly:true, secure:process.env.NODE_ENV==="production", sameSite:"lax", path:"/", maxAge:600 });
}

export async function consumeOAuthState(): Promise<string | null> {
  const store = await cookies();
  const state = store.get(STATE_COOKIE)?.value ?? null;
  store.delete(STATE_COOKIE);
  return state;
}

export async function setDiscordSession(session: DiscordSession): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, seal(session), {
    httpOnly:true, secure:process.env.NODE_ENV==="production", sameSite:"lax", path:"/", maxAge:60*60*24*7
  });
}

export async function clearDiscordSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}

export async function getDiscordSession(): Promise<DiscordSession | null> {
  const store = await cookies();
  const value = store.get(SESSION_COOKIE)?.value;
  if (!value) return null;
  const session = unseal<DiscordSession>(value);
  if (!session || !session.userId || !session.accessToken || !session.refreshToken) {
    store.delete(SESSION_COOKIE);
    return null;
  }

  // Refresh before the short-lived Discord access token expires. Discord rotates
  // refresh tokens, so both tokens and the new expiration are re-sealed together.
  if (session.expiresAt > Date.now() + 90_000) return session;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  try {
    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: session.refreshToken
    });
    const response = await fetch(`${DISCORD_API}/oauth2/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store"
    });
    if (!response.ok) {
      store.delete(SESSION_COOKIE);
      return null;
    }
    const token = await response.json() as {
      access_token: string;
      refresh_token: string;
      expires_in: number;
    };
    const refreshed: DiscordSession = {
      ...session,
      accessToken: token.access_token,
      refreshToken: token.refresh_token,
      expiresAt: Date.now() + token.expires_in * 1000
    };
    await setDiscordSession(refreshed);
    return refreshed;
  } catch {
    return null;
  }
}

export async function exchangeDiscordCode(code: string): Promise<DiscordSession> {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Discord OAuth credentials are not configured.");
  const body = new URLSearchParams({
    client_id:clientId, client_secret:clientSecret, grant_type:"authorization_code",
    code, redirect_uri:getDiscordRedirectUri()
  });
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method:"POST", headers:{"content-type":"application/x-www-form-urlencoded"}, body, cache:"no-store"
  });
  if (!response.ok) throw new Error("Discord authorization code exchange failed.");
  const token = await response.json() as {access_token:string;refresh_token:string;expires_in:number};
  const profileResponse = await fetch(`${DISCORD_API}/users/@me`, {
    headers:{authorization:`Bearer ${token.access_token}`}, cache:"no-store"
  });
  if (!profileResponse.ok) throw new Error("Could not read the Discord profile.");
  const profile = await profileResponse.json() as {id:string;username:string;global_name?:string|null;avatar?:string|null};
  return {
    userId:profile.id, username:profile.username, globalName:profile.global_name??null,
    avatar:profile.avatar??null, accessToken:token.access_token, refreshToken:token.refresh_token,
    expiresAt:Date.now()+token.expires_in*1000
  };
}

export async function getManagedGuilds(session: DiscordSession): Promise<ManagedGuild[]> {
  const db = getDb();
  const now = Date.now();

  // Persist this cache in Neon rather than relying on a cookie that cannot be
  // updated during a Server Component render. All Vercel instances share it.
  const [cached] = await db.select({
    guilds: discordGuildCache.guilds,
    fetchedAt: discordGuildCache.fetchedAt,
    retryAfter: discordGuildCache.retryAfter
  }).from(discordGuildCache)
    .where(eq(discordGuildCache.userId, session.userId))
    .limit(1);

  const cacheAge = cached ? now - cached.fetchedAt.getTime() : Number.POSITIVE_INFINITY;
  let userGuilds: ManagedGuild[];

  if (cached && cacheAge < GUILD_PERMISSION_CACHE_MS) {
    userGuilds = cached.guilds as ManagedGuild[];
  } else if (cached?.retryAfter && cached.retryAfter.getTime() > now) {
    const seconds = Math.ceil((cached.retryAfter.getTime() - now) / 1000);
    throw new GuildVerificationError(`Discord is temporarily rate-limiting server verification. Try again in about ${seconds} seconds.`);
  } else {
    const guildResponse = await fetch(`${DISCORD_API}/users/@me/guilds`, {
      headers: { authorization: `Bearer ${session.accessToken}` },
      cache: "no-store"
    });

    if (guildResponse.status === 429) {
      let payload: { retry_after?: number } = {};
      try { payload = await guildResponse.json() as { retry_after?: number }; } catch {}
      const headerRetryAfter = Number(guildResponse.headers.get("retry-after"));
      const bodyRetryAfter = Number(payload.retry_after);
      const retrySeconds = Number.isFinite(bodyRetryAfter) && bodyRetryAfter > 0
        ? bodyRetryAfter
        : Number.isFinite(headerRetryAfter) && headerRetryAfter > 0
          ? headerRetryAfter
          : 30;
      const retryAt = new Date(Date.now() + Math.ceil(retrySeconds * 1000));
      await db.insert(discordGuildCache).values({
        userId: session.userId,
        guilds: cached?.guilds ?? [],
        fetchedAt: cached?.fetchedAt ?? new Date(0),
        retryAfter: retryAt
      }).onConflictDoUpdate({
        target: discordGuildCache.userId,
        set: { retryAfter: retryAt }
      });
      console.warn("[discord] guild list rate limited", {
        retrySeconds,
        scope: guildResponse.headers.get("x-ratelimit-scope") ?? "unknown",
        global: guildResponse.headers.get("x-ratelimit-global") ?? "false"
      });
      throw new GuildVerificationError(`Discord is temporarily rate-limiting server verification. Try again in about ${Math.ceil(retrySeconds)} seconds.`);
    }

    if (!guildResponse.ok) {
      const status = guildResponse.status;
      const message = status === 401
        ? "Your Discord access has expired. Sign out of 1964 and sign in with Discord again."
        : status === 403
          ? "Discord did not grant the server-list permission. Sign out, sign in again, and approve the requested Discord access."
          : `Discord could not return your server list (HTTP ${status}). Refresh and try again.`;
      console.error("[discord] guild list verification failed", { status });
      throw new GuildVerificationError(message);
    }

    userGuilds = await guildResponse.json() as ManagedGuild[];
    if (!Array.isArray(userGuilds)) {
      throw new GuildVerificationError("Discord returned an unexpected server-list response. Sign in again and retry.");
    }

    await db.insert(discordGuildCache).values({
      userId: session.userId,
      guilds: userGuilds,
      fetchedAt: new Date(),
      retryAfter: null
    }).onConflictDoUpdate({
      target: discordGuildCache.userId,
      set: { guilds: userGuilds, fetchedAt: new Date(), retryAfter: null }
    });
  }

  const installedRows = await db
    .select({ guildId: guildSettings.guildId })
    .from(guildSettings);
  const installed = new Set(installedRows.map(row => row.guildId));
  return userGuilds.filter(guild => {
    const permissions = BigInt(guild.permissions || "0");
    const administrator = (permissions & (BigInt(1) << BigInt(3))) !== BigInt(0);
    const manageGuild = (permissions & (BigInt(1) << BigInt(5))) !== BigInt(0);
    return installed.has(guild.id) && (guild.owner || administrator || manageGuild);
  });
}

export async function checkGuildAccess(guildId:string) {
  const session=await getDiscordSession();
  if(!session) return {ok:false as const,status:401,error:"Sign in with Discord to continue."};
  let guild:ManagedGuild|undefined;
  try { guild=(await getManagedGuilds(session)).find(item=>item.id===guildId); }
  catch (error) {
    console.error("[guild-access] verification failed", error instanceof Error ? error.message : "unknown error");
    const message = error instanceof GuildVerificationError
      ? error.message
      : "The server access check could not reach the 1964 database. Refresh and try again.";
    return {ok:false as const,status:502,error:message};
  }
  if(!guild) return {ok:false as const,status:403,error:"You need Manage Server or Administrator access, and 1964 must be installed in this server."};
  const [config]=await getDb().select().from(guildSettings).where(eq(guildSettings.guildId,guildId)).limit(1);
  if(!config) return {ok:false as const,status:404,error:"1964 has not initialised this server yet."};
  return {ok:true as const,session,guild,config};
}

export function safeProfile(session:DiscordSession) {
  return {id:session.userId,username:session.username,globalName:session.globalName,avatar:session.avatar};
}

export function constantTimeEqual(left:string,right:string):boolean {
  const a=Buffer.from(left),b=Buffer.from(right);
  return a.length===b.length&&timingSafeEqual(a,b);
}
