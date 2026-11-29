const features = [
  ["01","Moderation","Warnings, timeouts, kicks, bans, and staff audit history."],
  ["02","Server controls","Create channels and roles, assign members, and manage structure."],
  ["03","Welcome & safety","Welcome flows, goodbye messages, AutoMod and log channels."],
  ["04","Tickets","Private support channels, staff routing and ticket panels."],
  ["05","Custom commands","Build server-specific prefix commands from the dashboard."],
  ["06","One control panel","Configure your servers from a single authenticated workspace."]
];

export default function HomePage() {
  const inviteUrl = "https://discord.com/oauth2/authorize?client_id=1576398408309018825&permissions=1125899906842623&integration_type=0&scope=bot%20applications.commands";
  return <main className="shell">
    <nav className="nav">
      <a className="brand" href="/"><span className="brand-mark">19</span><span>1964</span></a>
      <div className="nav-links"><a href="#features">Features</a><a href="#platform">Platform</a><a href="/dashboard">Dashboard</a></div>
      <a className="nav-cta" href="/dashboard">Open Control Panel <span>↗</span></a>
    </nav>
    <section className="hero">
      <div className="eyebrow"><i/> THE CONTROL LAYER FOR YOUR COMMUNITY</div>
      <h1>Your server.<br/><span>Under control.</span></h1>
      <p className="hero-copy">A Discord administration platform for moderation, member support, server structure, welcome flows and custom commands — managed from one control panel.</p>
      <div className="hero-actions"><a className="primary-btn" href="/dashboard">Open Control Panel <span>↗</span></a><a className="secondary-btn" href={inviteUrl}>Add 1964 to Discord ↗</a></div>
      <div className="hero-meta"><span>GUILD-SCOPED SETTINGS</span><i/><span>DISCORD OAUTH</span><i/><span>GATEWAY-FIRST</span></div>
    </section>
    <section className="preview" id="platform">
      <div className="preview-top"><div><div className="section-kicker">PLATFORM OVERVIEW</div><h2>One place to run your server.</h2></div><span className="status"><b/> ADMIN CONTROL PLANE</span></div>
      <div className="dashboard-frame">
        <aside className="frame-side"><div className="mini-brand"><span className="brand-mark">19</span> 1964</div><small>WORKSPACE</small><div className="side-active">◈ &nbsp; Overview</div><div className="side-item">⚒ &nbsp; Moderation</div><div className="side-item">◉ &nbsp; Server tools</div><div className="side-item">✳ &nbsp; Welcome & AutoMod</div><div className="side-item">▤ &nbsp; Tickets</div><div className="side-item">⌘ &nbsp; Custom commands</div><div className="side-bottom">SETTINGS<br/><span>◐ &nbsp; Modules</span></div></aside>
        <div className="frame-main"><div className="frame-heading"><div><div className="section-kicker">SERVER OVERVIEW</div><h3>Every operation, in one place.</h3></div><span className="server-pill"><b/> Discord Gateway</span></div>
          <div className="stats-grid"><div className="stat-card"><small>MODERATION</small><strong>01</strong><span>Case management</span></div><div className="stat-card"><small>SUPPORT</small><strong>02</strong><span>Ticket workflows</span></div><div className="stat-card"><small>CONFIGURATION</small><strong>03</strong><span>Server-scoped settings</span></div></div>
          <div className="activity-card"><div className="activity-head"><b>Administration modules</b><span>CONTROL PANEL</span></div>{features.slice(0,4).map((feature)=><div className="activity-row" key={feature[0]}><i>{feature[0]}</i><span><b>{feature[1]}</b><small>{feature[2]}</small></span><em>MODULE</em></div>)}</div>
        </div>
      </div>
    </section>
    <section className="features-section" id="features">
      <div className="section-kicker">BUILT AS A PLATFORM</div>
      <div className="features-heading"><h2>Less bot clutter.<br/><span>More control.</span></h2><p>Enable only the tools you need. Each server keeps separate settings, permissions, support queues, custom commands and moderation history.</p></div>
      <div className="feature-grid">{features.map(([number,title,description])=><article className="feature-card" key={number}><span>{number}</span><h3>{title}</h3><p>{description}</p><i>↗</i></article>)}</div>
    </section>
    <footer><a className="brand" href="/"><span className="brand-mark">19</span><span>1964</span></a><span>One platform. Every community.</span><span>© 2026 1964</span></footer>
  </main>;
}
