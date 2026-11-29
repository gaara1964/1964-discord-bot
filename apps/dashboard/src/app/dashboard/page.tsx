import Link from "next/link";
import { getDiscordSession, getManagedGuilds } from "@/lib/discord-auth";

export const dynamic = "force-dynamic";

export default async function DashboardHome() {
  const session = await getDiscordSession();
  let guilds: Awaited<ReturnType<typeof getManagedGuilds>> = [];
  let loadError = "";
  if (session) {
    try { guilds = await getManagedGuilds(session); }
    catch { loadError = "Discord could not load your servers. Try refreshing the page."; }
  }

  return <main className="admin-shell">
    <header className="admin-topbar">
      <Link className="admin-brand" href="/"><span className="admin-mark">19</span>1964 <small>CONTROL</small></Link>
      <div className="admin-top-actions">
        {session ? <><span className="admin-user">{session.globalName || session.username}</span><form action="/api/auth/logout" method="post"><button className="ghost-button" formAction="/api/auth/logout">Sign out</button></form></> : <a className="primary-button" href="/api/auth/discord">Continue with Discord</a>}
      </div>
    </header>

    {!session ? <section className="admin-login">
      <div className="admin-kicker">1964 COMMUNITY OPERATIONS</div>
      <h1>One control room<br/><span>for every server.</span></h1>
      <p>Sign in with Discord to manage the servers where you have Manage Server or Administrator access and 1964 is installed.</p>
      <a className="primary-button" href="/api/auth/discord">Sign in with Discord <b>↗</b></a>
      <small>Your Discord access token is stored in an encrypted, HttpOnly session cookie. The bot token never reaches the browser.</small>
    </section> : <section className="guild-directory">
      <div className="admin-kicker">WORKSPACE / SERVERS</div>
      <div className="directory-heading"><div><h1>Your servers</h1><p>Select a server to open its administration panel.</p></div><span className="directory-count">{guilds.length} AVAILABLE</span></div>
      {loadError && <div className="notice notice-error">{loadError}</div>}
      {guilds.length === 0 ? <div className="empty-state"><div className="empty-icon">◈</div><h2>No manageable servers found</h2><p>Make sure 1964 is installed in your server and your Discord account has Manage Server or Administrator permission.</p><a href="https://discord.com/oauth2/authorize?client_id=1576398408309018825&permissions=1099780189238&scope=bot%20applications.commands&integration_type=0" className="secondary-button">Add 1964 to a server ↗</a></div> :
        <div className="guild-grid">{guilds.map(guild=><Link href={`/dashboard/${guild.id}`} className="guild-card" key={guild.id}>
          <div className="guild-avatar">{guild.icon ? <img src={`https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`} alt=""/> : guild.name.slice(0,1).toUpperCase()}</div>
          <div className="guild-card-text"><strong>{guild.name}</strong><small>{guild.owner ? "Server owner" : "Administrator access"}</small></div>
          <span className="guild-arrow">↗</span>
        </Link>)}</div>
      }
    </section>}
    <footer className="admin-footer"><span>1964 ADMINISTRATION</span><span>Discord OAuth • Guild-scoped access • Neon data</span></footer>
  </main>;
}
