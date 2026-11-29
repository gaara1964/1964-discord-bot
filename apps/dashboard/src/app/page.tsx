const features = [
  ["01","Moderation","AutoMod, moderation history, and safer communities."],
  ["02","Economy","A separate wallet and economy for every server."],
  ["03","Levels","XP, activity, and progression built around your guild."],
  ["04","Tickets","Organised member support and private conversations."],
  ["05","AI assistant","A configurable assistant with usage controls."],
  ["06","One dashboard","Manage your servers without juggling commands."]
];

export default function HomePage() {
  const clientId = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
  const inviteUrl = clientId
    ? `https://discord.com/oauth2/authorize?client_id=${clientId}&permissions=67584&integration_type=0&scope=bot%20applications.commands`
    : "https://discord.com/developers/applications";

  return <main className="shell">
    <nav className="nav">
      <a className="brand" href="/"><span className="brand-mark">19</span><span>1964</span></a>
      <div className="nav-links"><a href="#features">Features</a><a href="#platform">Platform</a></div>
      <a className="nav-cta" href={inviteUrl}>Add to Discord <span>↗</span></a>
    </nav>
    <section className="hero">
      <div className="eyebrow"><i/> THE CONTROL LAYER FOR YOUR COMMUNITY</div>
      <h1>Your server.<br/><span>Under control.</span></h1>
      <p className="hero-copy">One bot for the work behind a great Discord community. Moderation, economy, levels, tickets, and AI — configured from one place.</p>
      <div className="hero-actions"><a className="primary-btn" href={inviteUrl}>Add 1964 to Discord <span>↗</span></a><a className="secondary-btn" href="#features">Explore features ↓</a></div>
      <div className="hero-meta"><span>BUILT FOR COMMUNITIES</span><i/><span>POWERED BY NEON</span><i/><span>GATEWAY-FIRST</span></div>
    </section>
    <section className="preview" id="platform">
      <div className="preview-top"><div><div className="section-kicker">PLATFORM OVERVIEW</div><h2>Everything connected.</h2></div><span className="status"><b/> CORE FOUNDATION</span></div>
      <div className="dashboard-frame">
        <aside className="frame-side"><div className="mini-brand"><span className="brand-mark">19</span> 1964</div><small>WORKSPACE</small><div className="side-active">◈ &nbsp; Overview</div><div className="side-item">◉ &nbsp; Moderation</div><div className="side-item">◌ &nbsp; Economy</div><div className="side-item">⌁ &nbsp; Levels</div><div className="side-item">▤ &nbsp; Tickets</div><div className="side-item">✳ &nbsp; AI assistant</div><div className="side-bottom">SETTINGS<br/><span>◐ &nbsp; Server config</span></div></aside>
        <div className="frame-main"><div className="frame-heading"><div><div className="section-kicker">SERVER OVERVIEW</div><h3>Your community, at a glance.</h3></div><span className="server-pill"><b/> Gateway architecture</span></div>
          <div className="stats-grid"><div className="stat-card"><small>YOUR SERVERS</small><strong>—</strong><span>Connect Discord to begin</span></div><div className="stat-card"><small>MEMBERS</small><strong>—</strong><span>Guild analytics next</span></div><div className="stat-card"><small>MOD ACTIONS</small><strong>—</strong><span>Audit foundation ready</span></div></div>
          <div className="activity-card"><div className="activity-head"><b>Platform modules</b><span>INITIAL RELEASE</span></div><div className="activity-row"><i>⌘</i><span><b>Gateway worker</b><small>Persistent Discord connection</small></span><em>FOUNDATION</em></div><div className="activity-row"><i>◫</i><span><b>Neon database</b><small>Guild-scoped data model</small></span><em>FOUNDATION</em></div><div className="activity-row"><i>◈</i><span><b>Dashboard</b><small>Next.js application shell</small></span><em>FOUNDATION</em></div></div>
        </div>
      </div>
    </section>
    <section className="features-section" id="features">
      <div className="section-kicker">BUILT AS A PLATFORM</div>
      <div className="features-heading"><h2>Less bot clutter.<br/><span>More community.</span></h2><p>Turn on the tools your server needs. Each guild keeps its own settings and economy, while the platform stays manageable from one dashboard.</p></div>
      <div className="feature-grid">{features.map(([number,title,description])=><article className="feature-card" key={number}><span>{number}</span><h3>{title}</h3><p>{description}</p><i>↗</i></article>)}</div>
    </section>
    <footer><a className="brand" href="/"><span className="brand-mark">19</span><span>1964</span></a><span>One platform. Every community.</span><span>© 2026 1964</span></footer>
  </main>;
}
