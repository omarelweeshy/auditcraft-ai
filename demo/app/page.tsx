"use client";
import { useState } from "react";
import sample from "../fixtures/sample.json";

type Review = "PENDING" | "APPROVED" | "REJECTED";
const initial = () =>
  sample.findings.map((f) => ({
    ...f,
    approval: "PENDING" as Review,
    reviewerNotes: "",
  }));
const tabs = ["Findings", "Evidence", "Screenshots", "Sample proposal"];

export default function Demo() {
  const [tab, setTab] = useState(tabs[0]);
  const [findings, setFindings] = useState(initial);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("All checks");
  const [notice, setNotice] = useState("");
  const approved = findings.filter((f) => f.approval === "APPROVED").length;
  const evidence = sample.evidence.filter(
    (e) =>
      (filter === "All checks" ||
        (filter === "Issues" ? !e.passed : e.passed)) &&
      (!selected || e.id === selected),
  );
  function update(id: string, change: Partial<(typeof findings)[number]>) {
    setFindings((current) =>
      current.map((f) => (f.id === id ? { ...f, ...change } : f)),
    );
    setNotice("Your changes stay in this tab. Reload to reset.");
  }
  function exportReview() {
    const payload = {
      demo: true,
      source: "Audit of a made-up website, 9 October 2026",
      exportedAt: new Date().toISOString(),
      findings: findings.filter((f) => f.approval === "APPROVED"),
      evidence: sample.evidence,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "auditcraft-reviewed-findings.json";
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Downloaded your approved findings.");
  }
  return (
    <div className="shell">
      <aside className="sidebar">
        <a href="/" className="brand">
          <span className="mark">a</span>
          <span>
            AuditCraft<span className="brand-ai">AI</span>
          </span>
        </a>
        <p className="sidebar-label">WORKSPACE</p>
        <div className="nav-active">◈ &nbsp; Audit</div>
        <a
          className="nav-link"
          href="/sample-proposal.pdf"
          target="_blank"
          rel="noreferrer"
        >
          ↗ &nbsp; Sample proposal
        </a>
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
            Workspace <span className="slash">/</span> Fieldwork Studio
          </span>
          <span className="pill">NO SIGN-UP</span>
        </header>
        <div className="content">
          <div className="demo-banner">
            <strong>Demo</strong>
            <span>
              Real checks on a made-up website, from 9 October 2026. Nothing is
              scanned live.
            </span>
          </div>
          <div className="hero">
            <div>
              <h1>
                Find what to fix.
                <br />
                <em>Send the proposal.</em>
              </h1>
              <p className="intro">
                Review each finding, check its evidence and choose what goes in
                the proposal.
              </p>
            </div>
            <div className="score">
              <span>
                {sample.score.total}
                <small>/100</small>
              </span>
              <p>Website score</p>
              <small>From 33 checks</small>
            </div>
          </div>
          <section className="project-card" aria-label="Audit details">
            <div>
              <span className="eyebrow">MADE-UP CLIENT</span>
              <h2>Fieldwork Studio</h2>
              <p>Interior design, Cairo</p>
            </div>
            <div className="project-stats">
              <div>
                <strong>{sample.evidence.length}</strong>
                <span>checks</span>
              </div>
              <div>
                <strong>
                  {approved}/{findings.length}
                </strong>
                <span>findings approved</span>
              </div>
              <div>
                <strong>1</strong>
                <span>page checked</span>
              </div>
            </div>
          </section>
          <div className="category-grid">
            {sample.score.breakdown.map((c) => (
              <div className="category" key={c.category}>
                <span>{c.category}</span>
                <strong>
                  {c.score}
                  <small>/100</small>
                </strong>
                <div className="track">
                  <div style={{ width: `${c.score}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div
            className="tabs"
            role="tablist"
            aria-label="Audit sections"
            onKeyDown={(event) => {
              const index = tabs.indexOf(tab);
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % tabs.length
                  : event.key === "ArrowLeft"
                    ? (index + tabs.length - 1) % tabs.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? tabs.length - 1
                        : null;
              if (next === null) return;
              event.preventDefault();
              setTab(tabs[next]);
              document.getElementById(`tab-${next}`)?.focus();
            }}
          >
            {tabs.map((t) => (
              <button
                role="tab"
                aria-selected={tab === t}
                tabIndex={tab === t ? 0 : -1}
                id={`tab-${tabs.indexOf(t)}`}
                aria-controls="audit-panel"
                key={t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <p className="notice" role="status">
            {notice}
          </p>
          <section
            id="audit-panel"
            role="tabpanel"
            aria-labelledby={`tab-${tabs.indexOf(tab)}`}
          >
            {tab === tabs[0] && (
              <>
                <div className="section-heading">
                  <div>
                    <h2>Review the findings</h2>
                    <p>Edit, approve or reject each one.</p>
                  </div>
                  <button
                    className="secondary"
                    onClick={() => {
                      setFindings(initial());
                      setNotice("Your review was reset.");
                    }}
                  >
                    Reset review
                  </button>
                </div>
                <div className="findings">
                  {findings.map((f, i) => (
                    <article className="finding" key={f.id}>
                      <div className="finding-head">
                        <span className="number">0{i + 1}</span>
                        <div>
                          <span className="eyebrow">{f.category}</span>
                          <h3>{f.title}</h3>
                        </div>
                        <span className={`badge ${f.approval.toLowerCase()}`}>
                          {f.approval.toLowerCase()}
                        </span>
                      </div>
                      <p>{f.explanation}</p>
                      <div className="finding-meta">
                        <span>{f.severity} severity</span>
                        <span>
                          {Math.round(f.confidence * 100)}% confidence
                        </span>
                        <span>{f.effort}</span>
                      </div>
                      <label>
                        What to do
                        <textarea
                          aria-label={`Recommendation for ${f.title}`}
                          value={f.recommendation}
                          maxLength={2000}
                          onChange={(e) =>
                            update(f.id, {
                              recommendation: e.target.value,
                              approval: "PENDING",
                            })
                          }
                        />
                      </label>
                      <label>
                        Your notes
                        <input
                          aria-label={`Notes for ${f.title}`}
                          value={f.reviewerNotes}
                          maxLength={2000}
                          placeholder="Add a note…"
                          onChange={(e) =>
                            update(f.id, { reviewerNotes: e.target.value })
                          }
                        />
                      </label>
                      <div className="finding-actions">
                        <button
                          className="text-button"
                          onClick={() => {
                            setSelected(f.evidenceIds[0]);
                            setFilter("All checks");
                            setTab(tabs[1]);
                          }}
                        >
                          See evidence ↗
                        </button>
                        <div>
                          <button
                            className="secondary"
                            onClick={() =>
                              update(f.id, { approval: "REJECTED" })
                            }
                          >
                            Reject
                          </button>
                          <button
                            className="primary"
                            disabled={!f.recommendation.trim()}
                            onClick={() =>
                              update(f.id, { approval: "APPROVED" })
                            }
                          >
                            Approve finding
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                <div className="export-bar">
                  <p>
                    <strong>
                      {approved} approved finding{approved === 1 ? "" : "s"}
                    </strong>
                    <br />
                    Download them with their evidence.
                  </p>
                  <button
                    className="primary"
                    disabled={!approved}
                    onClick={exportReview}
                  >
                    Download findings ↓
                  </button>
                </div>
              </>
            )}
            {tab === tabs[1] && (
              <>
                <div className="section-heading">
                  <div>
                    <h2>Every check</h2>
                    <p>What each tool measured on the page.</p>
                  </div>
                  <label>
                    Show
                    <select
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option>All checks</option>
                      <option>Issues</option>
                      <option>Passed</option>
                    </select>
                  </label>
                </div>
                {selected && (
                  <button
                    className="secondary"
                    onClick={() => setSelected(null)}
                  >
                    Show all evidence
                  </button>
                )}
                <p className="eyebrow">{evidence.length} CHECKS SHOWN</p>
                <div className="evidence-list">
                  {evidence.map((e) => (
                    <article className="evidence" key={e.id}>
                      <div>
                        <span
                          className={`badge ${e.passed ? "approved" : "pending"}`}
                        >
                          {e.passed ? "Passed" : "Issue"}
                        </span>
                        <span className="eyebrow">{e.category}</span>
                      </div>
                      <h3>{e.check}</h3>
                      <dl>
                        <dt>Observed</dt>
                        <dd>{e.observed}</dd>
                        <dt>Expected</dt>
                        <dd>{e.expected}</dd>
                        <dt>Method</dt>
                        <dd>{e.method}</dd>
                        <dt>Tool</dt>
                        <dd>
                          {e.tool} · {e.toolVersion}
                        </dd>
                        <dt>Recorded</dt>
                        <dd>{e.timestamp}</dd>
                      </dl>
                    </article>
                  ))}
                </div>
              </>
            )}
            {tab === tabs[2] && (
              <>
                <h2>Screenshots</h2>
                <p>The website as it was checked, with its mistakes.</p>
                <div className="captures">
                  <figure>
                    <figcaption>DESKTOP</figcaption>
                    <a href="/desktop.png" target="_blank" rel="noreferrer">
                      <img
                        src="/desktop.png"
                        alt="Desktop view of the Fieldwork Studio website"
                      />
                    </a>
                  </figure>
                  <figure>
                    <figcaption>MOBILE</figcaption>
                    <a href="/mobile.png" target="_blank" rel="noreferrer">
                      <img
                        src="/mobile.png"
                        alt="Mobile view of the Fieldwork Studio website"
                      />
                    </a>
                  </figure>
                </div>
              </>
            )}
            {tab === tabs[3] && (
              <div className="proposal">
                <h2>Sample proposal</h2>
                <p>
                  A PDF made by the full app, with the approved findings, a plan
                  and the limits of the audit.
                </p>
                <div className="sample-note">
                  Your changes in this demo do not change this PDF.
                </div>
                <a
                  className="primary"
                  href="/sample-proposal.pdf"
                  target="_blank"
                  rel="noreferrer"
                >
                  Open sample proposal ↗
                </a>
                <a className="secondary" href="/sample-proposal.pdf" download>
                  Download PDF ↓
                </a>
                <div className="methodology">
                  <h3>The full app</h3>
                  <p>
                    Playwright takes the screenshots and axe-core checks
                    accessibility. PostgreSQL, Redis and BullMQ run the rest.
                  </p>
                  <p>
                    This demo shows one saved audit. The full app runs on your
                    computer and only checks its own test website for now.
                  </p>
                </div>
              </div>
            )}
          </section>
          <footer>
            AuditCraft AI <span>Website audits and proposals</span>
            <small>Made-up data, no tracking</small>
          </footer>
        </div>
      </main>
    </div>
  );
}
