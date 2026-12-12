const modules = [
  { index: "01", title: "Projects", description: "Create, organize and version your video projects.", state: "FOUNDATION" },
  { index: "02", title: "Content planner", description: "Shape scripts into structured, editable scene plans.", state: "PLANNED" },
  { index: "03", title: "Motion editor", description: "Build scenes with typography, interface motion and diagrams.", state: "PLANNED" },
  { index: "04", title: "Render queue", description: "Preview, render and review production exports.", state: "PLANNED" },
];

export default function HomePage() {
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="/" aria-label="Anithium Motion Studio home">
          <span className="brand-symbol">A<span>.</span></span>
          <span className="brand-name">ANITHIUM<small>MOTION STUDIO</small></span>
        </a>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="navigation" aria-label="Main navigation">
          <a className="nav-item selected" href="/">Overview</a>
          <a className="nav-item" href="/projects">Projects</a>
          <a className="nav-item" href="#planner">Content planner</a>
          <a className="nav-item" href="#editor">Motion editor</a>
          <a className="nav-item" href="#renders">Render queue</a>
        </nav>
        <div className="sidebar-bottom"><span className="status-led" /> INTERNAL WORKSPACE<small>ANITHIUM / AMS 0.1</small></div>
      </aside>
      <section className="main-content">
        <header className="topbar">
          <div><p className="overline">WORKSPACE / OVERVIEW</p><h1>Production overview</h1></div>
          <div className="system-state"><span className="status-led" /> FOUNDATION PHASE</div>
        </header>
        <section className="hero">
          <div className="hero-copy">
            <p className="overline">ANITHIUM CREATIVE SYSTEM</p>
            <h2>Ideas into motion.<br /><span>With intent.</span></h2>
            <p className="hero-description">A controlled workspace for turning sharp ideas into distinctive, motion-led stories.</p>
            <div className="hero-meta"><span>01 / CREATIVE WORKSPACE</span><span>EST. 2026</span></div>
          </div>
          <div className="motion-mark" aria-hidden="true">
            <div className="ring ring-a" /><div className="ring ring-b" /><div className="ring ring-c" />
            <div className="mark-core">A<span>/</span></div><div className="mark-point" />
          </div>
          <span className="hero-corner">AMS — 001</span>
        </section>
        <section className="section-header" id="projects">
          <div><p className="overline">PRODUCTION WORKFLOW</p><h2>Studio modules</h2></div>
          <span className="section-note">SYSTEMS / 04</span>
        </section>
        <div className="module-grid">
          {modules.map((module) => (
            <article className="module-card" key={module.index}>
              <div className="module-card-top"><span>{module.index}</span><span className="card-arrow">↗</span></div>
              <h3>{module.title}</h3><p>{module.description}</p>
              <div className="module-card-bottom"><span>{module.state}</span><span className="tiny-line" /></div>
            </article>
          ))}
        </div>
        <footer className="footer"><span>ANITHIUM MOTION STUDIO</span><span>DESIGNED FOR CONTROL. BUILT FOR CREATION.</span></footer>
      </section>
    </main>
  );
}
