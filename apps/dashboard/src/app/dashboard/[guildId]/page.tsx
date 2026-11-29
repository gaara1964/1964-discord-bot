import Link from "next/link";
import { checkGuildAccess } from "@/lib/discord-auth";
import { GuildControlPanel } from "@/components/guild-control-panel";

export const dynamic = "force-dynamic";

export default async function GuildDashboardPage({params}:{params:Promise<{guildId:string}>}) {
  const {guildId}=await params;
  const access=await checkGuildAccess(guildId);
  if(!access.ok) return <main className="admin-shell"><header className="admin-topbar"><Link className="admin-brand" href="/"><span className="admin-mark">19</span>1964 <small>CONTROL</small></Link></header><section className="access-error"><div className="admin-kicker">ACCESS CHECK</div><h1>Server access unavailable</h1><p>{access.error}</p><Link className="secondary-button" href="/dashboard">Back to servers</Link></section></main>;
  return <GuildControlPanel guildId={guildId} guildName={access.guild.name} guildIcon={access.guild.icon}/>;
}
