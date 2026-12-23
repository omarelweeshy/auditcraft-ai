import Link from "next/link";

/** Sidebar and top bar shared by the sample audit and the page checker. */
export default function Shell({
  page,
  crumb,
  children,
}: {
  page: "sample" | "check";
  crumb: string;
  children: React.ReactNode;
}) {
  const links = [
    { id: "sample", href: "/", label: "Sample audit" },
    { id: "check", href: "/check", label: "Check your page" },
  ];
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="mark">a</span>
          <span>
            AuditCraft<span className="brand-ai">AI</span>
          </span>
        </Link>
        <nav aria-label="Pages">
          {links.map((x) => (
            <Link
              key={x.id}
              href={x.href}
              className={x.id === page ? "nav-link nav-active" : "nav-link"}
              aria-current={x.id === page ? "page" : undefined}
            >
              {x.label}
            </Link>
          ))}
          <a
            className="nav-link nav-extra"
            href="/sample-proposal.pdf"
            target="_blank"
            rel="noreferrer"
          >
            Sample proposal ↗
          </a>
        </nav>
        <div className="sidebar-foot">
          <span className="status-dot" /> Demo
          <p>
            Checked by tools,
            <br />
            approved by you.
          </p>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span> {crumb}
          </span>
          <span className="pill">NO SIGN-UP</span>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
