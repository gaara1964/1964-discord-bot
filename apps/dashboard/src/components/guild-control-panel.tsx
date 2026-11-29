"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";

type GuildSettings = {
  prefix: string;
  xpEnabled: boolean;
  economyEnabled: boolean;
  automodEnabled: boolean;
  ticketsEnabled: boolean;
  aiEnabled: boolean;
  welcomeChannelId: string | null;
  goodbyeChannelId: string | null;
  logChannelId: string | null;
  settings: Record<string, unknown>;
};
type Command = { id: string; name: string; response: string; enabled: boolean };
type ModCase = { id: string; targetUserId: string; moderatorUserId: string; action: string; reason: string | null; createdAt: string };
type Ticket = { id: string; channelId: string | null; ownerUserId: string; status: string; subject: string | null; createdAt: string };
type AuditLog = { id: string; actorUserId: string | null; action: string; targetId: string | null; metadata: Record<string, unknown>; createdAt: string };
type McpConnection = {
  id: string; label: string; toolsets: string[]; readOnly: boolean; allowDestructive: boolean;
  createdAt: string; lastUsedAt: string | null; expiresAt: string | null; revokedAt: string | null;
};
type McpSecret = { endpoint: string; token: string; authorization: string };
type TicketCategory = { id: string; name: string; categoryChannelId: string | null; supportRoleId: string | null; description: string; emoji: string; enabled: boolean };
type RolePanel = { id: string; channelId: string; messageId: string | null; title: string; description: string; options: Array<{roleId:string;label:string;emoji?:string|null}>; enabled: boolean };
type AutoResponse = { id: string; trigger: string; matchType: string; response: string; cooldownSeconds: number; enabled: boolean };

const nav = [
  ["overview","Overview","◫"],["moderation","Moderation","⚒"],["server","Server tools","◈"],
  ["welcome","Welcome & AutoMod","✳"],["tickets","Tickets & support","▤"],["server","Server tools","◈"],["commands","Custom commands","⌘"],["audit","Audit log","≡"],["modules","Modules","◉"],["mcp","AI / MCP access","⟡"]
] as const;
type Tab = typeof nav[number][0];

export function GuildControlPanel({guildId,guildName,guildIcon}:{guildId:string;guildName:string;guildIcon:string|null}) {
  const [tab,setTab]=useState<Tab>("overview");
  const [settings,setSettings]=useState<GuildSettings|null>(null);
  const [commands,setCommands]=useState<Command[]>([]);
  const [cases,setCases]=useState<ModCase[]>([]);
  const [tickets,setTickets]=useState<Ticket[]>([]);
  const [auditLogs,setAuditLogs]=useState<AuditLog[]>([]);
  const [mcpConnections,setMcpConnections]=useState<McpConnection[]>([]);
  const [mcpEndpoint,setMcpEndpoint]=useState("https://one964-bot-worker-b1t0.onrender.com/mcp");
  const [mcpLabel,setMcpLabel]=useState("My AI assistant");
  const [mcpProfile,setMcpProfile]=useState<"read"|"admin">("read");
  const [mcpAllowDestructive,setMcpAllowDestructive]=useState(false);
  const [mcpSecret,setMcpSecret]=useState<McpSecret|null>(null);
  const [ticketCategories,setTicketCategories]=useState<TicketCategory[]>([]);
  const [rolePanels,setRolePanels]=useState<RolePanel[]>([]);
  const [autoResponses,setAutoResponses]=useState<AutoResponse[]>([]);
  const [newTicketCategoryName,setNewTicketCategoryName]=useState("");
  const [newTicketCategoryChannelId,setNewTicketCategoryChannelId]=useState("");
  const [newTicketCategorySupportRoleId,setNewTicketCategorySupportRoleId]=useState("");
  const [newTicketCategoryEmoji,setNewTicketCategoryEmoji]=useState("🎫");
  const [newTicketCategoryDescription,setNewTicketCategoryDescription]=useState("");
  const [rolePanelTitle,setRolePanelTitle]=useState("Choose your roles");
  const [rolePanelDescription,setRolePanelDescription]=useState("Press a button to add or remove a role.");
  const [rolePanelChannelId,setRolePanelChannelId]=useState("");
  const [rolePanelOptionsText,setRolePanelOptionsText]=useState("");
  const [autoRoleIdsText,setAutoRoleIdsText]=useState("");
  const [welcomeMessage,setWelcomeMessage]=useState("");
  const [goodbyeMessage,setGoodbyeMessage]=useState("");
  const [rulesText,setRulesText]=useState("");
  const [suggestionChannelId,setSuggestionChannelId]=useState("");
  const [autoTrigger,setAutoTrigger]=useState("");
  const [autoMatchType,setAutoMatchType]=useState("contains");
  const [autoReplyText,setAutoReplyText]=useState("");
  const [autoCooldown,setAutoCooldown]=useState("30");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [jobId,setJobId]=useState("");
  const [commandName,setCommandName]=useState("");
  const [commandResponse,setCommandResponse]=useState("");
  const [modAction,setModAction]=useState("warn");
  const [roleAction,setRoleAction]=useState("assign_role");
  const [editChannelId,setEditChannelId]=useState("");
  const [editChannelName,setEditChannelName]=useState("");
  const [editChannelTopic,setEditChannelTopic]=useState("");
  const [editRoleId,setEditRoleId]=useState("");
  const [editRoleName,setEditRoleName]=useState("");
  const [editRoleColor,setEditRoleColor]=useState("#8b5cf6");
  const [targetUserId,setTargetUserId]=useState("");
  const [reason,setReason]=useState("");
  const [duration,setDuration]=useState("3600");
  const [channelName,setChannelName]=useState("");
  const [channelType,setChannelType]=useState("text");
  const [parentId,setParentId]=useState("");
  const [roleName,setRoleName]=useState("");
  const [memberForRole,setMemberForRole]=useState("");
  const [roleId,setRoleId]=useState("");
  const [channelId,setChannelId]=useState("");
  const [rename,setRename]=useState(guildName);
  const [blockedTerms,setBlockedTerms]=useState("");
  const [supportRoleId,setSupportRoleId]=useState("");
  const [ticketCategoryId,setTicketCategoryId]=useState("");
  const [ticketPanelChannelId,setTicketPanelChannelId]=useState("");

  const api=useCallback(async (path:string,init?:RequestInit)=>{
    const response=await fetch(path,{...init,headers:{"content-type":"application/json",...(init?.headers||{})},cache:"no-store"});
    const payload=await response.json().catch(()=>({error:"Invalid server response."}));
    if(!response.ok) throw new Error(payload.error||"Request failed.");
    return payload;
  },[]);
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    try {
      // Verify Discord server access first. This response refreshes the
      // short-lived encrypted-session cache before the other API requests run.
      const s=await api(`/api/guilds/${guildId}/settings`);
      const [c,m,t,audit,mcp,categories,roles,replies]=await Promise.all([
        api(`/api/guilds/${guildId}/custom-commands`),
        api(`/api/guilds/${guildId}/moderation`),
        api(`/api/guilds/${guildId}/tickets`),
        api(`/api/guilds/${guildId}/audit-logs`),
        api(`/api/guilds/${guildId}/mcp-connections`),
        api(`/api/guilds/${guildId}/ticket-categories`),
        api(`/api/guilds/${guildId}/role-panels`),
        api(`/api/guilds/${guildId}/auto-responses`)
      ]);
      const next=s.settings as GuildSettings;
      setSettings(next);setCommands(c.commands);setCases(m.cases);setTickets(t.tickets);setAuditLogs(audit.logs);
      setMcpConnections(mcp.connections);setMcpEndpoint(mcp.endpoint);
      setTicketCategories(categories.categories);setRolePanels(roles.panels);setAutoResponses(replies.responses);
      setBlockedTerms(((next.settings?.blockedTerms as string[]|undefined)||[]).join("\n"));
      setSupportRoleId(String(next.settings?.ticketSupportRoleId||""));
      setTicketCategoryId(String(next.settings?.ticketCategoryId||""));
      setTicketPanelChannelId(String(next.settings?.ticketPanelChannelId||""));
      setAutoRoleIdsText(((next.settings?.autoRoleIds as string[]|undefined)||[]).join("\n"));
      setWelcomeMessage(String(next.settings?.welcomeMessage||""));
      setGoodbyeMessage(String(next.settings?.goodbyeMessage||""));
      setRulesText(String(next.settings?.rulesText||""));
      setSuggestionChannelId(String(next.settings?.suggestionChannelId||""));
    } catch(e) { setError(e instanceof Error?e.message:"Could not load server data."); }
    finally { setLoading(false); }
  },[api,guildId]);
  useEffect(()=>{void load();},[load]);

  useEffect(()=>{
    if(!jobId) return;
    const timer=setInterval(async()=>{
      try {
        const data=await api(`/api/guilds/${guildId}/jobs/${jobId}`);
        if(data.job.status==="completed") {setNotice("Action completed successfully.");setJobId("");void load();}
        else if(data.job.status==="dead") {setError(data.job.lastError||"The bot could not complete that action.");setJobId("");}
      } catch { /* keep polling through short deploy restarts */ }
    },3000);
    return ()=>clearInterval(timer);
  },[api,guildId,jobId,load]);

  async function save(patch:Record<string,unknown>) {
    setBusy(true);setError("");setNotice("");
    try { const data=await api(`/api/guilds/${guildId}/settings`,{method:"PATCH",body:JSON.stringify(patch)});setSettings(data.settings);setNotice("Settings saved."); }
    catch(e){setError(e instanceof Error?e.message:"Could not save settings.");}
    finally{setBusy(false);}
  }
  async function queueAction(payload:Record<string,unknown>) {
    setBusy(true);setError("");setNotice("");
    try {const data=await api(`/api/guilds/${guildId}/actions`,{method:"POST",body:JSON.stringify(payload)});setJobId(data.job.id);setNotice("Action queued. Waiting for the bot…");}
    catch(e){setError(e instanceof Error?e.message:"Could not queue action.");}
    finally{setBusy(false);}
  }
  async function createCommand(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {await api(`/api/guilds/${guildId}/custom-commands`,{method:"POST",body:JSON.stringify({name:commandName,response:commandResponse})});setCommandName("");setCommandResponse("");await load();setNotice("Custom command created.");}
    catch(e){setError(e instanceof Error?e.message:"Could not create command.");}
    finally{setBusy(false);}
  }
  async function toggleCommand(command:Command) {
    try {await api(`/api/guilds/${guildId}/custom-commands`,{method:"PATCH",body:JSON.stringify({id:command.id,enabled:!command.enabled})});await load();}
    catch(e){setError(e instanceof Error?e.message:"Could not update command.");}
  }
  async function deleteCommand(id:string) {
    try {await api(`/api/guilds/${guildId}/custom-commands?id=${encodeURIComponent(id)}`,{method:"DELETE"});await load();setNotice("Command deleted.");}
    catch(e){setError(e instanceof Error?e.message:"Could not delete command.");}
  }
  async function saveWelcome(event:FormEvent) {
    event.preventDefault();
    await save({welcomeChannelId:settings?.welcomeChannelId||null,goodbyeChannelId:settings?.goodbyeChannelId||null,logChannelId:settings?.logChannelId||null,settings:{
      ...(settings?.settings||{}),
      blockedTerms:blockedTerms.split("\n").map(x=>x.trim()).filter(Boolean),
      autoRoleIds:autoRoleIdsText.split(/[\\n,]/).map(x=>x.trim()).filter(Boolean).slice(0,20),
      welcomeMessage,goodbyeMessage,rulesText,suggestionChannelId:suggestionChannelId||null,
      ticketSupportRoleId:supportRoleId||null,ticketCategoryId:ticketCategoryId||null,ticketPanelChannelId:ticketPanelChannelId||null
    }});
  }

  async function createTicketCategory(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      await api(`/api/guilds/${guildId}/ticket-categories`,{method:"POST",body:JSON.stringify({
        name:newTicketCategoryName,categoryChannelId:newTicketCategoryChannelId||null,
        supportRoleId:newTicketCategorySupportRoleId||null,emoji:newTicketCategoryEmoji,
        description:newTicketCategoryDescription
      })});
      setNewTicketCategoryName("");setNewTicketCategoryChannelId("");setNewTicketCategorySupportRoleId("");
      setNewTicketCategoryEmoji("🎫");setNewTicketCategoryDescription("");
      await load();setNotice("Ticket department created.");
    } catch(e){setError(e instanceof Error?e.message:"Could not create ticket department.");}
    finally{setBusy(false);}
  }

  async function toggleTicketCategory(category:TicketCategory) {
    try {
      await api(`/api/guilds/${guildId}/ticket-categories`,{method:"PATCH",body:JSON.stringify({id:category.id,enabled:!category.enabled})});
      await load();
    } catch(e){setError(e instanceof Error?e.message:"Could not update ticket department.");}
  }

  async function deleteTicketCategory(id:string) {
    try {
      await api(`/api/guilds/${guildId}/ticket-categories?id=${encodeURIComponent(id)}`,{method:"DELETE"});
      await load();setNotice("Ticket department deleted. Existing tickets are not removed.");
    } catch(e){setError(e instanceof Error?e.message:"Could not delete ticket department.");}
  }

  async function createRolePanel(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      const options=rolePanelOptionsText.split("\n").map(line=>{
        const [label,roleId,emoji]=line.split("|").map(value=>value.trim());
        return {label,roleId,emoji:emoji||undefined};
      }).filter(option=>option.label&&option.roleId);
      const data=await api(`/api/guilds/${guildId}/role-panels`,{method:"POST",body:JSON.stringify({
        channelId:rolePanelChannelId,title:rolePanelTitle,description:rolePanelDescription,options
      })});
      setJobId(data.job.id);setNotice("Role panel queued. The bot will publish the buttons after validating the roles.");
      setRolePanelOptionsText("");await load();
    } catch(e){setError(e instanceof Error?e.message:"Could not create role panel.");}
    finally{setBusy(false);}
  }

  async function toggleRolePanel(panel:RolePanel) {
    try {
      await api(`/api/guilds/${guildId}/role-panels`,{method:"PATCH",body:JSON.stringify({id:panel.id,enabled:!panel.enabled})});
      await load();
    } catch(e){setError(e instanceof Error?e.message:"Could not update role panel.");}
  }

  async function createAutoResponse(event:FormEvent) {
    event.preventDefault();setBusy(true);setError("");setNotice("");
    try {
      await api(`/api/guilds/${guildId}/auto-responses`,{method:"POST",body:JSON.stringify({
        trigger:autoTrigger,matchType:autoMatchType,response:autoReplyText,cooldownSeconds:Number(autoCooldown)
      })});
      setAutoTrigger("");setAutoReplyText("");await load();setNotice("Automatic customer reply created.");
    } catch(e){setError(e instanceof Error?e.message:"Could not create automatic reply.");}
    finally{setBusy(false);}
  }

  async function toggleAutoResponse(rule:AutoResponse) {
    try {
      await api(`/api/guilds/${guildId}/auto-responses`,{method:"PATCH",body:JSON.stringify({id:rule.id,enabled:!rule.enabled})});
      await load();
    } catch(e){setError(e instanceof Error?e.message:"Could not update automatic reply.");}
  }

  async function deleteAutoResponse(id:string) {
    try {
      await api(`/api/guilds/${guildId}/auto-responses?id=${encodeURIComponent(id)}`,{method:"DELETE"});
      await load();setNotice("Automatic reply deleted.");
    } catch(e){setError(e instanceof Error?e.message:"Could not delete automatic reply.");}
  }
  async function createMcpConnection(event:FormEvent) {
    event.preventDefault();
    setBusy(true);setError("");setNotice("");setMcpSecret(null);
    try {
      const data=await api(`/api/guilds/${guildId}/mcp-connections`,{
        method:"POST",
        body:JSON.stringify({label:mcpLabel,profile:mcpProfile,allowDestructive:mcpProfile==="admin"&&mcpAllowDestructive})
      });
      setMcpSecret({endpoint:data.endpoint,token:data.token,authorization:data.authorization});
      setMcpLabel("");
      await load();
      setNotice("MCP connection created. Copy its token now; it will not be displayed again.");
    } catch(e) {
      setError(e instanceof Error?e.message:"Could not create MCP connection.");
    } finally { setBusy(false); }
  }
  async function revokeMcpConnection(connectionId:string) {
    setBusy(true);setError("");setNotice("");
    try {
      await api(`/api/guilds/${guildId}/mcp-connections/${connectionId}`,{method:"DELETE"});
      if(mcpSecret) setMcpSecret(null);
      await load();
      setNotice("MCP connection revoked. Its token can no longer access this server.");
    } catch(e) {
      setError(e instanceof Error?e.message:"Could not revoke MCP connection.");
    } finally { setBusy(false); }
  }
  async function copyMcpValue(value:string,label:string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(`${label} copied to clipboard.`);
    } catch {
      setError("Clipboard access was blocked by the browser. Select and copy the value manually.");
    }
  }
  async function logout() {
    await fetch("/api/auth/logout",{method:"POST"});
    window.location.href="/dashboard";
  }
  const updateChannel=(key:"welcomeChannelId"|"goodbyeChannelId"|"logChannelId",value:string)=>{
    setSettings(current=>current?{...current,[key]:value}:current);
  };

  return <main className="control-shell">
    <aside className="control-sidebar">
      <Link href="/dashboard" className="admin-brand"><span className="admin-mark">19</span>1964</Link>
      <div className="sidebar-workspace">SERVER WORKSPACE</div>
      <div className="sidebar-server"><div className="guild-avatar small">{guildIcon?<img src={`https://cdn.discordapp.com/icons/${guildId}/${guildIcon}.png?size=64`} alt=""/>:guildName.slice(0,1).toUpperCase()}</div><span>{guildName}<small>Administration</small></span></div>
      <div className="sidebar-label">CONTROL PANEL</div>
      <nav className="control-nav">{nav.map(([key,label,icon])=><button key={key} className={tab===key?"selected":""} onClick={()=>setTab(key)}><i>{icon}</i>{label}</button>)}</nav>
      <div className="sidebar-bottom"><button onClick={()=>void logout()}>↪ Sign out</button><Link href="/dashboard">← All servers</Link></div>
    </aside>
    <section className="control-main">
      <header className="control-header"><div><div className="admin-kicker">1964 / {guildName.toUpperCase()}</div><h1>{nav.find(item=>item[0]===tab)?.[1]}</h1></div><div className="header-status"><i/> LIVE CONTROL PLANE</div></header>
      {notice&&<div className="notice notice-success">{notice}</div>}
      {error&&<div className="notice notice-error">{error}</div>}
      {jobId&&<div className="notice notice-pending">The bot is processing your request. This panel will update when it finishes.</div>}
      {loading?<div className="panel-card">Loading server configuration…</div>:!settings?<div className="panel-card">Could not load this server. {error}</div>:<>
        {tab==="overview"&&<div className="panel-grid">
          <div className="metric-card"><span>SERVER</span><strong>{guildName}</strong><small>Discord guild configuration</small></div>
          <div className="metric-card"><span>ACTIVE MODULES</span><strong>{[settings.xpEnabled,settings.economyEnabled,settings.automodEnabled,settings.ticketsEnabled,settings.aiEnabled].filter(Boolean).length}/5</strong><small>Enabled for this server</small></div>
          <div className="metric-card"><span>MODERATION CASES</span><strong>{cases.length}</strong><small>Latest 50 records</small></div>
          <div className="metric-card"><span>SUPPORT TICKETS</span><strong>{tickets.filter(t=>t.status==="open").length}</strong><small>Currently open</small></div>
          <div className="panel-card span-all"><div className="card-title"><div><span className="admin-kicker">QUICK ACCESS</span><h2>Server operations</h2></div><span className="muted-pill">BOT ONLINE</span></div>
            <div className="quick-actions"><button onClick={()=>setTab("moderation")}>Open moderation <b>↗</b></button><button onClick={()=>setTab("tickets")}>Manage support tickets <b>↗</b></button><button onClick={()=>setTab("server")}>Create server resources <b>↗</b></button><button onClick={()=>setTab("commands")}>Build a custom command <b>↗</b></button><button onClick={()=>setTab("audit")}>Review audit log <b>↗</b></button></div>
          </div>
          <div className="panel-card span-all"><div className="card-title"><div><span className="admin-kicker">MODULE STATUS</span><h2>Feature switches</h2></div></div>
            <div className="module-list">{[
              ["Auto-moderation",settings.automodEnabled,"automodEnabled"],["Welcome messages",Boolean(settings.welcomeChannelId),"welcomeChannelId"],["Tickets",settings.ticketsEnabled,"ticketsEnabled"],["XP & levels",settings.xpEnabled,"xpEnabled"],["Economy",settings.economyEnabled,"economyEnabled"],["AI assistant",settings.aiEnabled,"aiEnabled"]
            ].map(([label,enabled,key])=><div className="module-line" key={String(key)}><span>{label}</span><b className={enabled?"state-on":"state-off"}>{enabled?"ENABLED":"DISABLED"}</b></div>)}</div>
          </div>
        </div>}

        {tab==="modules"&&<div className="panel-card"><div className="card-title"><div><span className="admin-kicker">GUILD FEATURE FLAGS</span><h2>Enable what your server needs</h2><p>Each module can be enabled independently. Some features also require Discord Gateway intents and bot permissions.</p></div></div>
          <div className="settings-list">{[
            ["Auto-moderation","Remove configured blocked terms and record moderation events.","automodEnabled",settings.automodEnabled],
            ["Tickets & support","Allow members to open private support tickets.","ticketsEnabled",settings.ticketsEnabled],
            ["XP & levels","Award experience for eligible member messages.","xpEnabled",settings.xpEnabled],
            ["Economy","Enable the guild-scoped economy foundation.","economyEnabled",settings.economyEnabled],
            ["AI assistant","Enable the AI module flag; provider execution still needs configuration.","aiEnabled",settings.aiEnabled]
          ].map(([label,description,key,enabled])=><div className="setting-row" key={String(key)}><div><b>{label}</b><p>{description}</p></div><label className="switch"><input type="checkbox" checked={Boolean(enabled)} disabled={busy} onChange={e=>void save({[String(key)]:e.target.checked})}/><span/></label></div>)}</div>
        </div>}

          <form className="panel-card form-stack" onSubmit={createRolePanel}>
            <div className="card-title"><div><span className="admin-kicker">SELF-SERVICE ROLE BUTTONS</span><h2>Build a role selection panel</h2><p>Members press a role button to add it; pressing the same button again removes it. Each line below is label | role ID | emoji. Maximum 25 buttons.</p></div></div>
            <label>Panel title<input value={rolePanelTitle} onChange={e=>setRolePanelTitle(e.target.value)} maxLength={256} required/></label>
            <label>Description<textarea rows={2} value={rolePanelDescription} onChange={e=>setRolePanelDescription(e.target.value)} maxLength={4000}/></label>
            <label>Destination text channel ID<input value={rolePanelChannelId} onChange={e=>setRolePanelChannelId(e.target.value)} placeholder="Discord channel ID" required/></label>
            <label>Role buttons <small>One per line, e.g. Games | 123456789012345678 | 🎮</small><textarea rows={7} value={rolePanelOptionsText} onChange={e=>setRolePanelOptionsText(e.target.value)} placeholder={"Announcements | 123456789012345678 | 📢\nGaming | 223456789012345678 | 🎮\nEvents | 323456789012345678 | 🎉"} required/></label>
            <div><button className="primary-button" disabled={busy||Boolean(jobId)}>Create & publish role panel</button></div>
            <p className="empty-inline">For safety, 1964 rejects self-assignable roles that contain Administrator, moderation, server management or permission-management privileges.</p>
          </form>
          <div className="panel-card">
            <div className="card-title"><div><span className="admin-kicker">PUBLISHED ROLE MENUS</span><h2>Self-service panels</h2></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
            <div className="command-list">
              {rolePanels.map(panel=><div className="command-row" key={panel.id}>
                <div><b>{panel.title}</b><p>{panel.options.length} roles · channel {panel.channelId} · message {panel.messageId||"pending"}</p></div>
                <div className="command-controls"><b className={panel.enabled?"state-on":"state-off"}>{panel.enabled?"ACTIVE":"DISABLED"}</b><button className="text-button" onClick={()=>void toggleRolePanel(panel)}>{panel.enabled?"Disable":"Enable"}</button></div>
              </div>)}
              {rolePanels.length===0&&<p className="empty-inline">No self-service role menus have been published.</p>}
            </div>
          </div>
        {tab==="welcome"&&<div className="section-stack">
          <form className="panel-card form-stack" onSubmit={saveWelcome}>
            <div className="card-title"><div><span className="admin-kicker">MEMBER ONBOARDING</span><h2>Welcome, goodbye & automatic roles</h2><p>New members can receive configured roles and personalized welcome messages. This requires the Server Members privileged intent.</p></div></div>
            <label>Welcome channel ID<input value={settings.welcomeChannelId||""} onChange={e=>updateChannel("welcomeChannelId",e.target.value)} placeholder="Discord text channel ID"/></label>
            <label>Welcome message<textarea rows={3} value={welcomeMessage} onChange={e=>setWelcomeMessage(e.target.value)} placeholder="Welcome {mention} to {server}! You are member #{memberCount}."/></label>
            <label>Goodbye channel ID<input value={settings.goodbyeChannelId||""} onChange={e=>updateChannel("goodbyeChannelId",e.target.value)} placeholder="Discord text channel ID"/></label>
            <label>Goodbye message<textarea rows={3} value={goodbyeMessage} onChange={e=>setGoodbyeMessage(e.target.value)} placeholder="{user} has left {server}."/></label>
            <label>Join auto-role IDs <small>One Discord role ID per line. The bot must be above these roles.</small><textarea rows={3} value={autoRoleIdsText} onChange={e=>setAutoRoleIdsText(e.target.value)} placeholder="123456789012345678"/></label>
            <label>Moderation log channel ID<input value={settings.logChannelId||""} onChange={e=>updateChannel("logChannelId",e.target.value)} placeholder="Discord text channel ID"/></label>
            <label>Suggestion channel ID<input value={suggestionChannelId} onChange={e=>setSuggestionChannelId(e.target.value)} placeholder="Channel for /suggest"/></label>
            <label>Server rules <small>Displayed by /rules.</small><textarea rows={5} maxLength={4000} value={rulesText} onChange={e=>setRulesText(e.target.value)} placeholder="Be respectful. No spam. Follow Discord's Terms of Service."/></label>
            <label>Blocked words <small>One phrase per line (up to 100).</small><textarea rows={4} value={blockedTerms} onChange={e=>setBlockedTerms(e.target.value)} placeholder={"spam phrase\nscam link"}/></label>
            <label>Message XP reward<input type="number" min="1" max="50" value={Number(settings.settings?.xpPerMessage||10)} onChange={e=>setSettings({...settings,settings:{...settings.settings,xpPerMessage:Number(e.target.value)}})}/></label>
            <div><button className="primary-button" disabled={busy}>Save onboarding & AutoMod settings</button></div>
          </form>

          <form className="panel-card form-stack" onSubmit={createAutoResponse}>
            <div className="card-title"><div><span className="admin-kicker">CUSTOMER SUPPORT AUTOMATION</span><h2>Automatic replies</h2><p>1964 can answer common questions when members type a configured phrase. Enable Message Content intent for the bot to read member messages.</p></div></div>
            <label>Trigger phrase<input value={autoTrigger} onChange={e=>setAutoTrigger(e.target.value)} maxLength={100} placeholder="price, support, how to join…" required/></label>
            <label>Match rule<select value={autoMatchType} onChange={e=>setAutoMatchType(e.target.value)}><option value="contains">Message contains phrase</option><option value="exact">Message exactly matches</option><option value="starts_with">Message starts with phrase</option></select></label>
            <label>Bot reply<textarea rows={4} value={autoReplyText} onChange={e=>setAutoReplyText(e.target.value)} maxLength={1900} placeholder="Hi {user}! Thanks for contacting us. Our team can help you in #support."/></label>
            <p className="empty-inline">Available placeholders: {"{user}"}, {"{mention}"}, {"{server}"}, {"{channel}"}. Mentions are disabled in automatic replies.</p>
            <label>Per-member cooldown in seconds<input type="number" min="0" max="86400" value={autoCooldown} onChange={e=>setAutoCooldown(e.target.value)}/></label>
            <div><button className="primary-button" disabled={busy||!autoTrigger.trim()||!autoReplyText.trim()}>Add automatic reply</button></div>
          </form>

          <div className="panel-card">
            <div className="card-title"><div><span className="admin-kicker">RESPONSE RULES</span><h2>Configured automatic replies</h2></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
            <div className="command-list">
              {autoResponses.map(rule=><div className="command-row" key={rule.id}>
                <div><b>{rule.trigger}</b><p>{rule.matchType.replace("_"," ")} · {rule.cooldownSeconds}s cooldown · {rule.response}</p></div>
                <div className="command-controls"><b className={rule.enabled?"state-on":"state-off"}>{rule.enabled?"ACTIVE":"PAUSED"}</b><button className="text-button" onClick={()=>void toggleAutoResponse(rule)}>{rule.enabled?"Pause":"Enable"}</button><button className="danger-text" onClick={()=>void deleteAutoResponse(rule.id)}>Delete</button></div>
              </div>)}
              {autoResponses.length===0&&<p className="empty-inline">No automatic replies configured yet.</p>}
            </div>
          </div>
        </div>}

        {tab==="moderation"&&<div className="section-stack">
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:modAction,targetUserId,reason,durationSeconds:Number(duration)});}}>
            <div className="card-title"><div><span className="admin-kicker">STAFF ACTION</span><h2>Moderate a member</h2><p>The bot executes the action and records it. Discord role hierarchy and permissions still apply.</p></div></div>
            <label>Action<select value={modAction} onChange={e=>setModAction(e.target.value)}><option value="warn">Warn</option><option value="timeout">Timeout</option><option value="untimeout">Remove timeout</option><option value="kick">Kick</option><option value="ban">Ban</option></select></label>
            <label>Member user ID<input value={targetUserId} onChange={e=>setTargetUserId(e.target.value)} placeholder="Discord user ID" required/></label>
            {modAction==="timeout"&&<label>Duration in seconds<input type="number" min="60" max="2419200" value={duration} onChange={e=>setDuration(e.target.value)}/></label>}
            <label>Reason<input value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason for this action"/></label>
            <div><button className="primary-button" disabled={busy||Boolean(jobId)}>Queue moderation action</button></div>
          </form>
          <div className="panel-card"><div className="card-title"><div><span className="admin-kicker">AUDIT TRAIL</span><h2>Recent moderation cases</h2></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
            <div className="data-table"><div className="table-head"><span>ACTION</span><span>MEMBER</span><span>MODERATOR</span><span>DATE</span></div>{cases.map(c=><div className="table-row" key={c.id}><b>{c.action.toUpperCase()}</b><span>{c.targetUserId}</span><span>{c.moderatorUserId}</span><span>{new Date(c.createdAt).toLocaleString()}</span></div>)}{cases.length===0&&<p className="empty-inline">No moderation cases recorded yet.</p>}</div>
          </div>
        </div>}

        {tab==="server"&&<div className="section-stack">
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"create_channel",name:channelName,channelType,parentId});}}>
            <div className="card-title"><div><span className="admin-kicker">CHANNEL MANAGEMENT</span><h2>Create a channel</h2></div></div>
            <label>Channel name<input value={channelName} onChange={e=>setChannelName(e.target.value)} placeholder="general or support" required/></label>
            <label>Type<select value={channelType} onChange={e=>setChannelType(e.target.value)}><option value="text">Text</option><option value="voice">Voice</option><option value="category">Category</option></select></label>
            <label>Parent category ID (optional)<input value={parentId} onChange={e=>setParentId(e.target.value)} placeholder="Discord category ID"/></label>
            <button className="primary-button" disabled={busy||Boolean(jobId)}>Create channel</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"create_role",name:roleName});}}>
            <div className="card-title"><div><span className="admin-kicker">ROLE MANAGEMENT</span><h2>Create a role</h2><p>New roles start with no special permissions. Configure their permissions and position in Discord after creation.</p></div></div>
            <label>Role name<input value={roleName} onChange={e=>setRoleName(e.target.value)} placeholder="Moderator" required/></label><button className="primary-button" disabled={busy||Boolean(jobId)}>Create role</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:roleAction,targetUserId:memberForRole,roleId,reason});}}>
            <div className="card-title"><div><span className="admin-kicker">MEMBER ROLES</span><h2>Assign or remove a role</h2></div></div>
            <label>Operation<select value={roleAction} onChange={e=>setRoleAction(e.target.value)}><option value="assign_role">Assign role</option><option value="remove_role">Remove role</option></select></label>
            <label>Member user ID<input value={memberForRole} onChange={e=>setMemberForRole(e.target.value)} required/></label>
            <label>Role ID<input value={roleId} onChange={e=>setRoleId(e.target.value)} required/></label>
            <label>Reason<input value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="primary-button" disabled={busy||Boolean(jobId)}>Submit role change</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"rename_server",name:rename,reason:"Changed from 1964 dashboard"});}}>
            <div className="card-title"><div><span className="admin-kicker">GUILD SETTINGS</span><h2>Rename server</h2></div></div>
            <label>Server name<input value={rename} onChange={e=>setRename(e.target.value)} required maxLength={100}/></label><button className="primary-button" disabled={busy||Boolean(jobId)}>Rename server</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"edit_channel",channelId:editChannelId,name:editChannelName||undefined,topic:editChannelTopic||undefined});}}>
            <div className="card-title"><div><span className="admin-kicker">CHANNEL EDITOR</span><h2>Rename channel or update topic</h2></div></div>
            <label>Channel ID<input value={editChannelId} onChange={e=>setEditChannelId(e.target.value)} required/></label>
            <label>New name<input value={editChannelName} onChange={e=>setEditChannelName(e.target.value)} placeholder="Leave blank to keep current"/></label>
            <label>New topic<input value={editChannelTopic} onChange={e=>setEditChannelTopic(e.target.value)} maxLength={1024} placeholder="Leave blank to keep current"/></label>
            <button className="primary-button" disabled={busy||Boolean(jobId)}>Save channel changes</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"edit_role",roleId:editRoleId,name:editRoleName||undefined,color:editRoleColor});}}>
            <div className="card-title"><div><span className="admin-kicker">ROLE EDITOR</span><h2>Update role appearance</h2><p>Bot and actor role hierarchy are checked when the action runs.</p></div></div>
            <label>Role ID<input value={editRoleId} onChange={e=>setEditRoleId(e.target.value)} required/></label>
            <label>New role name<input value={editRoleName} onChange={e=>setEditRoleName(e.target.value)} placeholder="Leave blank to keep current"/></label>
            <label>Role color (hex)<input value={editRoleColor} onChange={e=>setEditRoleColor(e.target.value)} placeholder="#8b5cf6"/></label>
            <button className="primary-button" disabled={busy||Boolean(jobId)}>Save role changes</button>
          </form>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void queueAction({action:"delete_channel",channelId,reason:"Deleted from 1964 dashboard"});}}>
            <div className="card-title"><div><span className="admin-kicker">DESTRUCTIVE ACTION</span><h2>Delete a channel</h2><p>This cannot be undone. Check the channel ID carefully before submitting.</p></div></div>
            <label>Channel ID<input value={channelId} onChange={e=>setChannelId(e.target.value)} required/></label><button className="danger-button" disabled={busy||Boolean(jobId)}>Delete channel</button>
          </form>
        </div>}

        {tab==="tickets"&&<div className="section-stack">
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void save({ticketsEnabled:true,settings:{...(settings.settings||{}),ticketSupportRoleId:supportRoleId||null,ticketCategoryId:ticketCategoryId||null,ticketPanelChannelId:ticketPanelChannelId||null}});}}>
            <div className="card-title"><div><span className="admin-kicker">SUPPORT CONFIGURATION</span><h2>Ticket system</h2><p>Enable tickets and set default routing. Use the department builder below for multi-category buttons.</p></div></div>
            <label>Support staff role ID<input value={supportRoleId} onChange={e=>setSupportRoleId(e.target.value)} placeholder="Role ID"/></label>
            <label>Ticket category ID<input value={ticketCategoryId} onChange={e=>setTicketCategoryId(e.target.value)} placeholder="Category channel ID"/></label>
            <label>Ticket panel channel ID<input value={ticketPanelChannelId} onChange={e=>setTicketPanelChannelId(e.target.value)} placeholder="Text channel ID"/></label>
            <button className="primary-button" disabled={busy}>Enable tickets & save routing</button>
          </form>
          <div className="panel-card form-stack"><div className="card-title"><div><span className="admin-kicker">PUBLISH ENTRY POINT</span><h2>Send ticket panel</h2></div></div>
            <label>Destination text channel ID<input value={channelId||ticketPanelChannelId} onChange={e=>setChannelId(e.target.value)} placeholder="Text channel ID"/></label><button className="primary-button" onClick={()=>void queueAction({action:"ticket_panel",channelId:channelId||ticketPanelChannelId})} disabled={busy||Boolean(jobId)}>Publish ticket panel</button>
          </div>
          <form className="panel-card form-stack" onSubmit={createTicketCategory}>
            <div className="card-title"><div><span className="admin-kicker">TICKET DEPARTMENT BUILDER</span><h2>Create a ticket category</h2><p>Set a department name, optional Discord category channel and support role. Members choose a department from your ticket buttons.</p></div></div>
            <label>Department name<input value={newTicketCategoryName} onChange={e=>setNewTicketCategoryName(e.target.value)} maxLength={80} placeholder="Billing, Technical Support, Partnerships…" required/></label>
            <label>Button emoji<input value={newTicketCategoryEmoji} onChange={e=>setNewTicketCategoryEmoji(e.target.value)} maxLength={16}/></label>
            <label>Discord parent category channel ID<input value={newTicketCategoryChannelId} onChange={e=>setNewTicketCategoryChannelId(e.target.value)} placeholder="Optional Discord category channel ID"/></label>
            <label>Support role ID<input value={newTicketCategorySupportRoleId} onChange={e=>setNewTicketCategorySupportRoleId(e.target.value)} placeholder="Optional role that can view and answer this department"/></label>
            <label>Initial ticket message<textarea rows={3} value={newTicketCategoryDescription} onChange={e=>setNewTicketCategoryDescription(e.target.value)} maxLength={1000} placeholder="Tell us what you need help with and a support agent will reply."/></label>
            <div><button className="primary-button" disabled={busy||!newTicketCategoryName.trim()}>Add ticket department</button></div>
          </form>
          <div className="panel-card">
            <div className="card-title"><div><span className="admin-kicker">DEPARTMENT ROUTING</span><h2>Ticket categories</h2><p>Disabled categories disappear from member ticket menus. Existing tickets remain available.</p></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
            <div className="command-list">
              {ticketCategories.map(category=><div className="command-row" key={category.id}>
                <div><b>{category.emoji} {category.name}</b><p>{category.description||"No custom description"} · Parent {category.categoryChannelId||"none"} · Support role {category.supportRoleId||"default"}</p></div>
                <div className="command-controls"><b className={category.enabled?"state-on":"state-off"}>{category.enabled?"ACTIVE":"DISABLED"}</b><button className="text-button" onClick={()=>void toggleTicketCategory(category)}>{category.enabled?"Disable":"Enable"}</button><button className="danger-text" onClick={()=>void deleteTicketCategory(category.id)}>Delete</button></div>
              </div>)}
              {ticketCategories.length===0&&<p className="empty-inline">No departments configured. The legacy single-button ticket panel remains available until you add categories.</p>}
            </div>
            <div className="quick-actions"><button onClick={()=>void queueAction({action:"ticket_category_panel",channelId:channelId||ticketPanelChannelId})} disabled={busy||Boolean(jobId)||!(channelId||ticketPanelChannelId)}>Publish all active department buttons <b>↗</b></button></div>
          </div>
          <div className="panel-card"><div className="card-title"><div><span className="admin-kicker">SUPPORT QUEUE</span><h2>Recent tickets</h2></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
            <div className="data-table"><div className="table-head"><span>STATUS</span><span>OWNER</span><span>CHANNEL</span><span>CREATED</span></div>{tickets.map(t=><div className="table-row" key={t.id}><b>{t.status.toUpperCase()}</b><span>{t.ownerUserId}</span><span>{t.channelId||"—"}</span><span>{new Date(t.createdAt).toLocaleString()}</span></div>)}{tickets.length===0&&<p className="empty-inline">No tickets yet.</p>}</div>
          </div>
        </div>}

        {tab==="audit"&&<div className="panel-card"><div className="card-title"><div><span className="admin-kicker">SERVER ACTIVITY</span><h2>Administration audit log</h2><p>Recent changes requested through the 1964 control panel and bot workflows.</p></div><button className="text-button" onClick={()=>void load()}>Refresh</button></div>
          <div className="data-table"><div className="table-head"><span>ACTION</span><span>OPERATOR</span><span>TARGET</span><span>DATE</span></div>{auditLogs.map(log=><div className="table-row" key={log.id}><b>{log.action.toUpperCase()}</b><span>{log.actorUserId||"System"}</span><span>{log.targetId||"—"}</span><span>{new Date(log.createdAt).toLocaleString()}</span></div>)}{auditLogs.length===0&&<p className="empty-inline">No audit events have been recorded yet.</p>}</div>
        </div>}
        {tab==="commands"&&<div className="section-stack">
          <form className="panel-card form-stack" onSubmit={createCommand}>
            <div className="card-title"><div><span className="admin-kicker">COMMAND BUILDER</span><h2>Create a custom command</h2><p>Members will invoke it as <code>{settings.prefix}command</code>. Requires Message Content Intent.</p></div></div>
            <label>Command trigger<input value={commandName} onChange={e=>setCommandName(e.target.value)} placeholder="rules" maxLength={32} required/></label>
            <label>Response<textarea value={commandResponse} onChange={e=>setCommandResponse(e.target.value)} rows={4} maxLength={1900} placeholder="Welcome {user}! Read the server rules." required/></label>
            <button className="primary-button" disabled={busy}>Create command</button>
          </form>
          <div className="panel-card"><div className="card-title"><div><span className="admin-kicker">YOUR SERVER COMMANDS</span><h2>Custom commands <small>{commands.length}/50</small></h2></div></div>
            <div className="command-list">{commands.map(command=><div className="command-row" key={command.id}><div><b>{settings.prefix}{command.name}</b><p>{command.response}</p></div><div className="command-controls"><button className="text-button" onClick={()=>void toggleCommand(command)}>{command.enabled?"Disable":"Enable"}</button><button className="danger-text" onClick={()=>void deleteCommand(command.id)}>Delete</button></div></div>)}{commands.length===0&&<p className="empty-inline">No custom commands have been created yet.</p>}</div>
          </div>
          <form className="panel-card form-stack" onSubmit={e=>{e.preventDefault();void save({prefix:settings.prefix});}}>
            <div className="card-title"><div><span className="admin-kicker">COMMAND PREFIX</span><h2>Change the prefix</h2></div></div>
            <label>Prefix<input value={settings.prefix} onChange={e=>setSettings({...settings,prefix:e.target.value})} maxLength={3}/></label><button className="primary-button" disabled={busy}>Save prefix</button>
          </form>
        </div>}
        {tab==="mcp"&&<div className="section-stack">
          <div className="panel-card">
            <div className="card-title">
              <div>
                <span className="admin-kicker">MODEL CONTEXT PROTOCOL</span>
                <h2>Connect an AI agent to {guildName}</h2>
                <p>Give a compatible MCP client access to 1964. Every connection is scoped to this Discord server, logged, independently revocable and expires automatically after 90 days.</p>
              </div>
              <span className="muted-pill">REMOTE MCP</span>
            </div>
            <div className="form-stack">
              <label>MCP server URL
                <input readOnly value={mcpEndpoint}/>
              </label>
              <div className="quick-actions">
                <button type="button" onClick={()=>void copyMcpValue(mcpEndpoint,"MCP server URL")}>Copy MCP URL <b>↗</b></button>
              </div>
              <p className="empty-inline">The AI client must support remote MCP over Streamable HTTP and custom Authorization headers. The URL alone does not grant access.</p>
            </div>
          </div>

          <form className="panel-card form-stack" onSubmit={createMcpConnection}>
            <div className="card-title">
              <div><span className="admin-kicker">NEW CONNECTION</span><h2>Create an AI access key</h2><p>Start with read-only access. You can create separate keys for different AI agents.</p></div>
            </div>
            <label>Connection name
              <input value={mcpLabel} onChange={e=>setMcpLabel(e.target.value)} maxLength={60} placeholder="Claude Desktop, Codex, Cursor…" required/>
            </label>
            <label>Access profile
              <select value={mcpProfile} onChange={e=>{setMcpProfile(e.target.value as "read"|"admin");if(e.target.value!=="admin")setMcpAllowDestructive(false);}}>
                <option value="read">Read-only — inspect server, messages, members, roles, tickets and audit information</option>
                <option value="admin">Administration — read and perform authorized server operations</option>
              </select>
            </label>
            {mcpProfile==="admin"&&<div className="setting-row">
              <div><b>Allow irreversible actions</b><p>Allows destructive tools such as delete channel, kick, ban and bulk changes. Without this, previews and non-destructive edits remain available.</p></div>
              <label className="switch"><input type="checkbox" checked={mcpAllowDestructive} onChange={e=>setMcpAllowDestructive(e.target.checked)}/><span/></label>
            </div>}
            <div><button className="primary-button" disabled={busy||!mcpLabel.trim()}>Create MCP connection</button></div>
          </form>

          {mcpSecret&&<div className="panel-card form-stack">
            <div className="card-title">
              <div><span className="admin-kicker">COPY THIS NOW</span><h2>Your new connection token</h2><p>This secret is shown only once. Store it in the AI client's secrets or secure configuration. Anyone holding it can use the permissions granted to this connection.</p></div>
            </div>
            <label>Bearer token
              <textarea readOnly rows={3} value={mcpSecret.token}/>
            </label>
            <div className="quick-actions">
              <button type="button" onClick={()=>void copyMcpValue(mcpSecret.token,"Bearer token")}>Copy token <b>↗</b></button>
              <button type="button" onClick={()=>void copyMcpValue(mcpSecret.authorization,"Authorization header")}>Copy Authorization header <b>↗</b></button>
            </div>
            <label>Example remote MCP configuration
              <textarea readOnly rows={8} value={JSON.stringify({
                mcpServers:{
                  "1964":{
                    url:mcpSecret.endpoint,
                    headers:{Authorization:mcpSecret.authorization}
                  }
                }
              },null,2)}/>
            </label>
            <div className="quick-actions">
              <button type="button" onClick={()=>void copyMcpValue(JSON.stringify({mcpServers:{"1964":{url:mcpSecret.endpoint,headers:{Authorization:mcpSecret.authorization}}}},null,2),"MCP configuration")}>Copy MCP configuration <b>↗</b></button>
              <button type="button" onClick={()=>setMcpSecret(null)}>Hide secret</button>
            </div>
          </div>}

          <div className="panel-card">
            <div className="card-title">
              <div><span className="admin-kicker">ACCESS CONTROL</span><h2>Active and revoked connections</h2><p>Revoke a key immediately if an AI client is lost, shared or no longer needed.</p></div>
              <button className="text-button" onClick={()=>void load()}>Refresh</button>
            </div>
            <div className="command-list">
              {mcpConnections.map(connection=><div className="command-row" key={connection.id}>
                <div>
                  <b>{connection.label}</b>
                  <p>{connection.readOnly?"READ ONLY":"ADMIN ACCESS"} · {connection.allowDestructive?"DESTRUCTIVE ACTIONS ENABLED":"DESTRUCTIVE ACTIONS BLOCKED"} · {connection.toolsets.length} tool groups</p>
                  <p>Created {new Date(connection.createdAt).toLocaleString()} · Last used {connection.lastUsedAt?new Date(connection.lastUsedAt).toLocaleString():"Never"} · Expires {connection.expiresAt?new Date(connection.expiresAt).toLocaleDateString():"Never"}</p>
                </div>
                <div className="command-controls">
                  <b className={connection.revokedAt?"state-off":"state-on"}>{connection.revokedAt?"REVOKED":"ACTIVE"}</b>
                  {!connection.revokedAt&&<button className="danger-text" disabled={busy} onClick={()=>void revokeMcpConnection(connection.id)}>Revoke</button>}
                </div>
              </div>)}
              {mcpConnections.length===0&&<p className="empty-inline">No MCP connections have been created for this server yet.</p>}
            </div>
          </div>

          <div className="panel-card">
            <div className="card-title"><div><span className="admin-kicker">CAPABILITY CATALOG</span><h2>Tools available to compatible AI clients</h2></div></div>
            <div className="module-list">
              {[
                ["Server discovery","Inspect server information, channels, roles and server statistics"],
                ["Moderation & members","Inspect members, review audit logs, timeout, kick or ban where enabled"],
                ["Channels & permissions","Create and edit channels, inspect or update permission overwrites"],
                ["Roles","Create, update, assign and remove roles"],
                ["Messages & community","Read and send messages, manage polls, forums, invites and scheduled events"],
                ["Tickets & customer support","Create ticket departments, publish buttons, read, close and reopen tickets"],
                ["Self-service roles","Build role button menus, assign/remove safe roles and configure join auto-roles"],
                ["Customer replies","Create keyword triggers, cooldowns and automatic customer-support replies"]
              ].map(([name,description])=><div className="module-line" key={name}><span><b>{name}</b><small>{description}</small></span><b className="state-on">AVAILABLE BY PROFILE</b></div>)}
            </div>
            <p className="empty-inline">The bot still needs the matching Discord permission for each operation. Member listing and welcome/goodbye automation may require privileged Gateway intents enabled in the Discord Developer Portal and on Render.</p>
          </div>
        </div>}
      </>}
      <footer className="control-footer"><span>1964 ADMINISTRATION</span><span>Changes are scoped to {guildName}.</span></footer>
    </section>
  </main>;
}
