"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  categories,
  stages,
  type Finding,
  type FindingInput,
  type Evidence,
  type Settings,
} from "../../../packages/core/src/model";
const reportSections = [
  "Summary",
  "Score",
  "Strengths",
  "Findings",
  "Plan",
  "Services",
  "Methodology",
];
type View =
  | "Overview"
  | "Prospects"
  | "Audit runs"
  | "Settings"
  | "New audit"
  | "Workspace";
const paths: Record<string, View> = {
  overview: "Overview",
  prospects: "Prospects",
  runs: "Audit runs",
  settings: "Settings",
  new: "New audit",
};
const tabs = [
  "Review",
  "Evidence",
  "Captures",
  "Timeline",
  "Report",
  "History",
];
const watchAddress = (changed: () => void) => {
  window.addEventListener("hashchange", changed);
  return () => window.removeEventListener("hashchange", changed);
};
/** The place in the app lives in the address, so reload, Back and bookmarks work. */
function usePlace() {
  const hash = useSyncExternalStore(
    watchAddress,
    () => window.location.hash,
    () => "",
  );
  const [page, id, tab] = hash.replace(/^#\/?/, "").split("/");
  const auditId = page === "audit" && id ? id : null;
  return {
    view: auditId ? ("Workspace" as View) : (paths[page] ?? "Overview"),
    auditId,
    tab: tabs.find((t) => t.toLowerCase() === tab) ?? tabs[0],
  };
}
const go = (view: View) => {
  window.location.hash =
    "/" + Object.keys(paths).find((k) => paths[k] === view);
};
const open = (id: string, tab = tabs[0]) => {
  window.location.hash = `/audit/${id}/${tab.toLowerCase()}`;
};
const finished = (status: string) =>
  ["FAILED", "CANCELLED", "COMPLETE", "REVIEW_REQUIRED"].includes(status);
const label = (s: string) => s.replaceAll("_", " ").toLowerCase();
const date = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const stamp = (s: string) =>
  new Date(s).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });
function Badge({ value }: { value: string }) {
  return <span className={`badge ${value.toLowerCase()}`}>{label(value)}</span>;
}
function Icon({ name }: { name: string }) {
  const paths: Record<string, React.ReactNode> = {
    Overview: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    Prospects: (
      <>
        <circle cx="9" cy="8" r="4" />
        <path d="M2 21v-3a7 7 0 0 1 14 0v3m0-17a4 4 0 0 1 0 8m4 9v-3a7 7 0 0 0-3-6" />
      </>
    ),
    "Audit runs": (
      <>
        <path d="m13 2-9 12h7l-1 8 10-12h-7z" />
      </>
    ),
    Settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z" />
      </>
    ),
  };
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      {paths[name] ?? <path d="M5 12h14m-7-7 7 7-7 7" />}
    </svg>
  );
}
export default function Workspace() {
  const [auth, setAuth] = useState<"loading" | "out" | "in">("loading"),
    [csrf, setCsrf] = useState(""),
    [dashboard, setDashboard] = useState<any>(null),
    [loaded, setLoaded] = useState<any>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [settings, setSettings] = useState<Settings | null>(null);
  const { view, auditId, tab } = usePlace();
  // An answer about the audit that was open before must not show up here.
  const audit = loaded?.id === auditId ? loaded : null;
  const problem = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) problem.current?.scrollIntoView({ block: "center" });
  }, [error]);
  useEffect(() => {
    setError("");
    setNotice("");
  }, [view, auditId]);
  const api = useCallback(
    async (url: string, method = "GET", data?: unknown, key?: string) => {
      const res = await fetch("/api/" + url, {
        method,
        headers: {
          "Content-Type": "application/json",
          "x-csrf-token": csrf,
          ...(key ? { "idempotency-key": key } : {}),
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401) setAuth("out");
        throw new Error(
          json.error ?? "Something went wrong. Please try again.",
        );
      }
      return json;
    },
    [csrf],
  );
  const refresh = useCallback(async () => {
    const d = await api("dashboard");
    setDashboard(d);
  }, [api]);
  useEffect(() => {
    fetch("/api/session")
      .then(async (r) => {
        if (r.ok) {
          const s = await r.json();
          setCsrf(s.csrf);
          setAuth("in");
        } else setAuth("out");
      })
      .catch(() => setAuth("out"));
  }, []);
  useEffect(() => {
    if (auth !== "in") return;
    void refresh().catch((e) => setError(e.message));
    void api("settings")
      .then(setSettings)
      .catch((e) => setError(e.message));
    const timer = setInterval(() => void refresh().catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [auth, api, refresh]);
  const load = useCallback(
    async (id: string) => {
      setLoaded(await api("audits/" + id));
    },
    [api],
  );
  useEffect(() => {
    if (!auditId || auth !== "in") return;
    void load(auditId).catch((e) => setError(e.message));
    const timer = setInterval(() => void load(auditId).catch(() => {}), 3000);
    return () => clearInterval(timer);
  }, [auditId, auth, load]);
  async function work(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password"));
    await work(async () => {
      await api("login", "POST", { password });
      const s = await api("session");
      setCsrf(s.csrf);
      setAuth("in");
    });
  }
  if (auth === "loading") return <div className="loading">Loading…</div>;
  if (auth === "out")
    return (
      <main className="login">
        <div className="login-story">
          <div className="wordmark">
            a<span>c</span>
            <small>AUDITCRAFT AI</small>
          </div>
          <h1>
            Find what to fix.
            <br />
            Send the proposal.
          </h1>
          <p>
            AuditCraft checks a website and lists the problems. You approve what
            goes in the proposal.
          </p>
          <div className="login-grid">
            <span>
              01
              <br />
              Check
            </span>
            <span>
              02
              <br />
              Review
            </span>
            <span>
              03
              <br />
              Propose
            </span>
          </div>
          <p className="fine">Independent project</p>
        </div>
        <form onSubmit={signIn} className="login-form">
          <h2>Welcome back</h2>
          <p>Sign in to your audits.</p>
          <label>
            Workspace password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={16}
            />
          </label>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "Signing in…" : "Open workspace ↗"}
          </button>
          <p className="fine">Use ADMIN_PASSWORD from your .env file.</p>
        </form>
      </main>
    );
  const audits = dashboard?.audits ?? [];
  const reviewing = audits.filter(
    (a: any) => a.status === "REVIEW_REQUIRED",
  ).length;
  const queued = audits.filter((a: any) => !finished(a.status)).length;
  return (
    <div className="shell">
      <aside className="sidebar" aria-label="Workspace">
        <button
          className="brand"
          onClick={() => go("Overview")}
          aria-label="AuditCraft overview"
        >
          <span className="monogram">
            ac<span>↗</span>
          </span>
          <span>
            AuditCraft<small>WEBSITE AUDITS</small>
          </span>
        </button>
        <p className="nav-label">WORKSPACE</p>
        <nav aria-label="Pages">
          {(["Overview", "Prospects", "Audit runs"] as View[]).map((v) => (
            <button
              key={v}
              onClick={() => go(v)}
              className={view === v ? "active" : ""}
              aria-current={view === v ? "page" : undefined}
            >
              <Icon name={v} />
              {v}
              {v === "Audit runs" && queued > 0 && (
                <span className="nav-count">{queued}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-note">
          <span className="signal" />
          TEST DATA
          <p>
            Real checks,
            <br />
            made-up clients.
          </p>
          <small>You approve every finding.</small>
        </div>
        <nav className="bottom-nav" aria-label="Settings and account">
          <button
            onClick={() => go("Settings")}
            className={view === "Settings" ? "active" : ""}
            aria-current={view === "Settings" ? "page" : undefined}
          >
            <Icon name="Settings" />
            Settings
          </button>
          <button
            onClick={() =>
              void work(async () => {
                await api("logout", "POST");
                setAuth("out");
              })
            }
          >
            ↪ Sign out
          </button>
        </nav>
        <div className="identity">
          <span>AC</span>
          <div>
            {settings?.businessName ?? "Your studio"}
            <small>Single-user workspace</small>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <span>
            Workspace <span className="slash">/</span>{" "}
            <strong>
              {view === "Workspace"
                ? (audit?.prospect?.businessName ?? "Audit")
                : view}
            </strong>
          </span>
          <div>
            <span
              className={`status-dot ${dashboard?.worker?.online ? "online" : ""}`}
            />
            {dashboard?.worker?.online ? "Worker online" : "Worker offline"}
            <span className="top-pill">LOCAL</span>
          </div>
        </header>
        <main className="content">
          {error && (
            <div className="error" role="alert" ref={problem}>
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}
          {notice && (
            <div className="success" role="status">
              {notice}
            </div>
          )}
          {(view === "Overview" || view === "Prospects") && (
            <>
              <div className="page-heading">
                <div>
                  <h1>{view === "Overview" ? "Overview" : "Prospects"}</h1>
                  <p>
                    {view === "Overview"
                      ? "Your audits at a glance."
                      : "Everyone you have checked a website for."}
                  </p>
                </div>
                <button className="primary" onClick={() => go("New audit")}>
                  ＋ New audit
                </button>
              </div>
              <div className="metrics">
                <Metric
                  label="TOTAL PROSPECTS"
                  value={dashboard?.prospects?.length ?? 0}
                  note="In your list"
                />
                <Metric
                  label="READY FOR REVIEW"
                  value={reviewing}
                  note="Waiting for you"
                  accent
                />
                <Metric
                  label="REPORTS CREATED"
                  value={dashboard?.stats?.reports ?? 0}
                  note="Saved versions"
                />
                <Metric
                  label="AUDITS IN QUEUE"
                  value={queued}
                  note={
                    dashboard?.worker?.online
                      ? "Worker is running"
                      : "Start the worker first"
                  }
                />
              </div>
              <div className="overview-grid">
                <section className="panel prospects-panel">
                  <div className="section-title">
                    <div>
                      <h2>Recent audits</h2>
                    </div>
                    <span className="muted">{audits.length} runs</span>
                  </div>
                  {!audits.length ? (
                    <div className="empty">
                      <h3>No audits yet</h3>
                      <p>Try one on the sample website, Fieldwork Studio.</p>
                      <button
                        className="secondary"
                        onClick={() => go("New audit")}
                      >
                        Start an audit ↗
                      </button>
                    </div>
                  ) : (
                    <div className="audit-list">
                      {audits
                        .slice(0, view === "Overview" ? 6 : 100)
                        .map((a: any, i: number) => (
                          <button
                            className="audit-row"
                            key={a.id}
                            onClick={() => open(a.id)}
                          >
                            <span className={`prospect-mark mark-${i % 3}`}>
                              {a.prospect.businessName.slice(0, 1)}
                            </span>
                            <span className="prospect-name">
                              <strong>{a.prospect.businessName}</strong>
                              <small>
                                {a.prospect.industry || "Made-up client"} · v
                                {a.version}
                              </small>
                            </span>
                            <Badge value={a.status} />
                            <span className="row-date">
                              {date(a.created_at)}
                            </span>
                            <span className="arrow">↗</span>
                          </button>
                        ))}
                    </div>
                  )}
                </section>
                <section className="editorial-card">
                  <h2>
                    Check it
                    <br />
                    before you send it.
                  </h2>
                  <div className="orbital">
                    <span>ac</span>
                    <i>01</i>
                    <i>02</i>
                    <i>03</i>
                  </div>
                  <p>
                    The tools find problems. You decide which ones reach your
                    client.
                  </p>
                  <span className="fine">CHECK → REVIEW → PROPOSE</span>
                </section>
              </div>
              <div className="lower-grid">
                <section className="panel">
                  <p className="eyebrow">ACTIVITY</p>
                  <div className="pulse">
                    <div>
                      <strong>
                        {dashboard?.stats?.duration
                          ? `${Math.round(dashboard.stats.duration)}s`
                          : "—"}
                      </strong>
                      <span>Average audit time</span>
                    </div>
                    <div>
                      <strong>
                        {
                          audits.filter((a: any) => a.status === "FAILED")
                            .length
                        }
                      </strong>
                      <span>Failed audits</span>
                    </div>
                  </div>
                </section>
                <section className="panel">
                  <p className="eyebrow">COMMON PROBLEMS</p>
                  <div className="category-chips">
                    {dashboard?.common?.length ? (
                      dashboard.common.slice(0, 4).map((c: any) => (
                        <span key={c.category}>
                          {c.category} <b>{c.count}</b>
                        </span>
                      ))
                    ) : (
                      <p className="muted">Shown after your first audit.</p>
                    )}
                  </div>
                </section>
              </div>
            </>
          )}
          {view === "New audit" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>New audit</h1>
                  <p>Runs on the sample website.</p>
                </div>
              </div>
              <NewAudit
                settings={settings}
                busy={busy}
                onSubmit={(data) =>
                  void work(async () => {
                    const a = await api(
                      "audits",
                      "POST",
                      data,
                      crypto.randomUUID(),
                    );
                    await refresh();
                    open(a.id, "Timeline");
                  })
                }
              />
            </>
          )}
          {view === "Audit runs" && (
            <>
              <div className="page-heading">
                <div>
                  <h1>Audit runs</h1>
                  <p>Every audit and its status.</p>
                </div>
                <Badge
                  value={dashboard?.worker?.online ? "ONLINE" : "OFFLINE"}
                />
              </div>
              <section className="panel">
                <div className="run-table">
                  <div className="run-row run-head">
                    <span>Prospect</span>
                    <span>Stage</span>
                    <span>Attempts</span>
                    <span>Status</span>
                    <span>Action</span>
                  </div>
                  {audits.map((a: any) => (
                    <div className="run-row" key={a.id}>
                      <button
                        className="text-button"
                        onClick={() => open(a.id)}
                      >
                        <strong>{a.prospect.businessName}</strong>
                        <small>
                          {a.id.slice(0, 8)} · v{a.version}
                        </small>
                      </button>
                      <span>{label(a.stage)}</span>
                      <span>{a.attempts} / 3</span>
                      <div>
                        <Badge value={a.status} />
                        {a.error && <p className="fine">{a.error.message}</p>}
                      </div>
                      <button
                        className="secondary small"
                        disabled={busy}
                        onClick={() =>
                          void work(async () => {
                            if (finished(a.status)) {
                              const run = await api(
                                `audits/${a.id}/retry`,
                                "POST",
                                {},
                                crypto.randomUUID(),
                              );
                              open(run.id, "Timeline");
                            } else
                              await api(`audits/${a.id}/cancel`, "POST", {});
                            await refresh();
                          })
                        }
                      >
                        {finished(a.status) ? "New version" : "Cancel"}
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}
          {view === "Settings" && settings && (
            <SettingsForm
              value={settings}
              busy={busy}
              save={(s) =>
                void work(async () => {
                  await api("settings", "PUT", s);
                  setSettings(s);
                  setNotice("Settings saved. Old reports do not change.");
                })
              }
            />
          )}
          {view === "Workspace" &&
            (!audit ? (
              <div className="empty">Loading…</div>
            ) : (
              <>
                <div className="page-heading audit-heading">
                  <div>
                    <button className="back" onClick={() => go("Prospects")}>
                      ← All prospects
                    </button>
                    <h1>
                      {audit.prospect.businessName}
                      <span className="heading-dot">.</span>
                    </h1>
                    <p>
                      {audit.prospect.website}{" "}
                      <span className="divider">|</span>{" "}
                      {audit.prospect.industry}{" "}
                      <span className="divider">|</span>{" "}
                      {audit.prospect.location}
                    </p>
                  </div>
                  <div className="heading-actions">
                    <Badge value={audit.status} />
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() =>
                        void work(async () => {
                          const a = await api(
                            `audits/${audit.id}/rerun`,
                            "POST",
                            {},
                            crypto.randomUUID(),
                          );
                          open(a.id, "Timeline");
                          await refresh();
                        })
                      }
                    >
                      ↻ Run new version
                    </button>
                  </div>
                </div>
                <div
                  className="workspace-tabs"
                  role="tablist"
                  aria-label="Prospect workspace"
                  onKeyDown={(e) => {
                    const i = tabs.indexOf(tab);
                    const next =
                      e.key === "ArrowRight"
                        ? (i + 1) % tabs.length
                        : e.key === "ArrowLeft"
                          ? (i + tabs.length - 1) % tabs.length
                          : e.key === "Home"
                            ? 0
                            : e.key === "End"
                              ? tabs.length - 1
                              : -1;
                    if (next < 0) return;
                    e.preventDefault();
                    open(audit.id, tabs[next]);
                    document.getElementById(`tab-${tabs[next]}`)?.focus();
                  }}
                >
                  {tabs.map((t) => (
                    <button
                      key={t}
                      id={`tab-${t}`}
                      role="tab"
                      aria-selected={tab === t}
                      aria-controls="audit-panel"
                      tabIndex={tab === t ? 0 : -1}
                      className={tab === t ? "active" : ""}
                      onClick={() => open(audit.id, t)}
                    >
                      {t}
                      {t === "Review" && <span>{audit.findings.length}</span>}
                    </button>
                  ))}
                </div>
                <div
                  id="audit-panel"
                  role="tabpanel"
                  aria-labelledby={`tab-${tab}`}
                >
                  {tab === "Review" && (
                    <Review
                      audit={audit}
                      busy={busy}
                      save={(f, approval) =>
                        void work(async () => {
                          const {
                            id,
                            auditId: _auditId,
                            approval: _approval,
                            revision,
                            ...input
                          } = f;
                          await api("findings/" + id, "PUT", {
                            finding: input,
                            approval,
                            revision,
                          });
                          await load(audit.id);
                          setNotice("Finding saved.");
                        })
                      }
                      revisions={(id) => api(`findings/${id}/revisions`)}
                      manual={(f) =>
                        void work(async () => {
                          await api(`audits/${audit.id}/findings`, "POST", f);
                          await load(audit.id);
                          setNotice("Finding added.");
                        })
                      }
                    />
                  )}
                  {tab === "Evidence" && (
                    <EvidenceExplorer
                      evidence={audit.evidence}
                      findings={audit.findings}
                    />
                  )}
                  {tab === "Captures" && (
                    <div className="capture-grid">
                      {audit.captures.map((c: any) => (
                        <section className="panel" key={c.id}>
                          <h2>{c.title}</h2>
                          <div className="capture-pair">
                            {["desktop", "mobile"].map((v) => (
                              <a
                                key={v}
                                href={"/api/artifacts/" + c.screenshots[v]}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <img
                                  src={"/api/artifacts/" + c.screenshots[v]}
                                  alt={`${v} full-page capture of ${c.title}`}
                                />
                                <span>
                                  {v} · {c.viewports[v].width} ×{" "}
                                  {c.viewports[v].height}
                                </span>
                              </a>
                            ))}
                          </div>
                          <p className="fine">
                            {c.robots} ·{" "}
                            {new Date(c.timestamp).toLocaleString()}
                          </p>
                          {c.warnings.map((w: string) => (
                            <p key={w} className="fine">
                              {w}
                            </p>
                          ))}
                        </section>
                      ))}
                    </div>
                  )}
                  {tab === "Timeline" && (
                    <div className="timeline-grid">
                      <section className="panel">
                        <h2>Timeline</h2>
                        <ol className="timeline">
                          {stages.map((s, i) => {
                            const events = audit.events.filter(
                              (e: any) => e.stage === s,
                            );
                            return (
                              <li
                                key={s}
                                className={events.length ? "done" : ""}
                              >
                                <span>
                                  {events.length
                                    ? "✓"
                                    : String(i + 1).padStart(2, "0")}
                                </span>
                                <div>
                                  <strong>{label(s)}</strong>
                                  <p>{events.at(-1)?.message ?? "Waiting"}</p>
                                </div>
                                {events.length > 0 && (
                                  <time>{stamp(events.at(-1).created_at)}</time>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </section>
                      <section className="panel">
                        <h2>Run details</h2>
                        <dl>
                          <dt>Correlation ID</dt>
                          <dd className="mono">{audit.id}</dd>
                          <dt>Attempts</dt>
                          <dd>{audit.attempts} / 3</dd>
                          <dt>Pages checked</dt>
                          <dd>
                            {audit.captures.length} / {audit.config.input.depth}
                          </dd>
                          <dt>Request budget</dt>
                          <dd>
                            {audit.config.limits?.maxRequests ?? "Not recorded"}
                          </dd>
                          <dt>Time budget</dt>
                          <dd>
                            {audit.config.limits
                              ? `${audit.config.limits.timeoutMs / 1000}s`
                              : "Not recorded"}
                          </dd>
                          <dt>Explanation provider</dt>
                          <dd>Templates</dd>
                        </dl>
                        {audit.error && (
                          <div className="error">{audit.error.message}</div>
                        )}
                        {!finished(audit.status) && (
                          <button
                            className="secondary"
                            disabled={busy}
                            onClick={() =>
                              void work(async () => {
                                await api(
                                  `audits/${audit.id}/cancel`,
                                  "POST",
                                  {},
                                );
                                await load(audit.id);
                              })
                            }
                          >
                            Cancel audit
                          </button>
                        )}
                      </section>
                    </div>
                  )}
                  {tab === "Report" && (
                    <ReportEditor
                      audit={audit}
                      busy={busy}
                      api={api}
                      act={work}
                      onFinalized={() => load(audit.id)}
                    />
                  )}
                  {tab === "History" && (
                    <section className="panel">
                      <div className="section-title">
                        <h2>History</h2>
                        <label>
                          Prospect status
                          <select
                            value={audit.prospect_status}
                            onChange={(e) =>
                              void work(async () => {
                                await api(
                                  "prospects/" + audit.prospect_id,
                                  "PUT",
                                  { status: e.target.value },
                                );
                                await load(audit.id);
                              })
                            }
                          >
                            {[
                              "NEW",
                              "AUDITING",
                              "REVIEW_REQUIRED",
                              "REPORT_READY",
                              "PROPOSAL_READY",
                              "CONTACTED",
                              "WON",
                              "LOST",
                              "ARCHIVED",
                            ].map((s) => (
                              <option key={s} value={s}>
                                {label(s)}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <div className="version-links">
                        {audits
                          .filter(
                            (a: any) => a.prospect_id === audit.prospect_id,
                          )
                          .map((a: any) => (
                            <button
                              className="secondary small"
                              key={a.id}
                              onClick={() => open(a.id)}
                            >
                              Audit v{a.version} · {label(a.status)}
                            </button>
                          ))}
                      </div>
                      {audit.events.map((e: any, i: number) => (
                        <div className="history-row" key={i}>
                          <time>
                            {date(e.created_at)} · {stamp(e.created_at)}
                          </time>
                          <Badge value={e.stage} />
                          <p>{e.message}</p>
                        </div>
                      ))}
                    </section>
                  )}
                </div>
              </>
            ))}
          <footer className="app-footer">
            <span>
              AuditCraft AI <span className="muted">/ Independent project</span>
            </span>
            <span>This version checks its own sample website only.</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
function Metric({
  label,
  value,
  note,
  accent = false,
}: {
  label: string;
  value: string | number;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className={"metric " + (accent ? "accent" : "")}>
      <p className="eyebrow">
        {label}
        <span>↗</span>
      </p>
      <strong>{String(value).padStart(2, "0")}</strong>
      <p>{note}</p>
    </div>
  );
}
function NewAudit({
  settings,
  busy,
  onSubmit,
}: {
  settings: Settings | null;
  busy: boolean;
  onSubmit: (data: any) => void;
}) {
  return (
    <div className="form-layout">
      <form
        className="panel form-panel"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          onSubmit({
            businessName: d.get("businessName"),
            website: d.get("website"),
            industry: d.get("industry"),
            location: d.get("location"),
            notes: d.get("notes"),
            services: d.getAll("services"),
            depth: Number(d.get("depth")),
            responsibleUse: d.get("responsibleUse") === "on",
            mode: "fixture",
            simulateFailure: d.get("failure") === "on",
            simulateAiFailure: d.get("aiFailure") === "on",
          });
        }}
      >
        <div className="section-title">
          <h2>Who is it for?</h2>
          <Badge value="TEST DATA" />
        </div>
        <div className="form-grid">
          <label>
            Business name
            <input
              name="businessName"
              defaultValue="Fieldwork Studio"
              required
              maxLength={120}
            />
          </label>
          <label>
            Website URL
            <input
              name="website"
              value="https://fixture.auditcraft.test/"
              readOnly
            />
          </label>
          <label>
            Industry
            <input
              name="industry"
              defaultValue="Interior design"
              maxLength={100}
            />
          </label>
          <label>
            Location
            <input
              name="location"
              defaultValue="Cairo, Egypt (fictional)"
              maxLength={100}
            />
          </label>
        </div>
        <label>
          Prospect notes
          <textarea
            name="notes"
            placeholder="Anything useful for the review."
            maxLength={2000}
          />
        </label>
        <fieldset>
          <legend>Services you could offer</legend>
          <div className="checkbox-grid">
            {settings?.services.map((s) => (
              <label className="check" key={s}>
                <input
                  type="checkbox"
                  name="services"
                  value={s}
                  defaultChecked
                />
                {s}
              </label>
            ))}
          </div>
        </fieldset>
        <label>
          Audit depth
          <select name="depth" defaultValue="1">
            <option value="1">Homepage only</option>
            <option value="4">Homepage and up to 3 more pages</option>
          </select>
        </label>
        <details>
          <summary>Test a failure</summary>
          <label className="check">
            <input type="checkbox" name="failure" />
            Fail once, then retry
          </label>
          <label className="check">
            <input type="checkbox" name="aiFailure" />
            Fail at the explanation step
          </label>
        </details>
        <label className="check responsible">
          <input type="checkbox" name="responsibleUse" required />I will review
          the findings before I use them. This is a made-up website.
        </label>
        <button className="primary" disabled={busy}>
          {busy ? "Starting…" : "Start audit ↗"}
        </button>
      </form>
      <aside className="guide" aria-label="What happens next">
        <h2>
          What happens
          <br />
          next.
        </h2>
        <ol>
          <li>A browser opens the website.</li>
          <li>The tools check each page.</li>
          <li>Each problem gets a short explanation.</li>
          <li>You edit and approve them.</li>
        </ol>
        <div className="notice">
          <strong>Sample website only</strong>
          <p>
            Real websites and AI providers are switched off in this version.
          </p>
        </div>
        <p className="fine">
          It does not scan for security holes, collect personal data or send
          email.
        </p>
      </aside>
    </div>
  );
}
function Review({
  audit,
  busy,
  save,
  manual,
  revisions,
}: {
  audit: any;
  busy: boolean;
  save: (f: Finding, approval: string) => void;
  manual: (f: FindingInput) => void;
  revisions: (id: string) => Promise<any>;
}) {
  const [selected, setSelected] = useState<string | null>(null),
    [drafts, setDrafts] = useState<Record<string, Finding>>({}),
    [viewport, setViewport] = useState("desktop"),
    [history, setHistory] = useState<any[]>([]),
    [filter, setFilter] = useState("ALL");
  const current =
    audit.findings.find((f: Finding) => f.id === selected) ?? audit.findings[0];
  useEffect(() => setHistory([]), [current?.id, current?.revision]);
  // Edits stay when another finding is opened, until the finding is saved.
  const unsaved = (f: Finding) => drafts[f.id]?.revision === f.revision;
  const draft: Finding | undefined =
    current && unsaved(current) ? drafts[current.id] : current;
  const refs = draft
    ? audit.evidence.filter((e: Evidence) => draft.evidenceIds.includes(e.id))
    : [];
  const capture =
    audit.captures.find((c: any) => c.finalUrl === refs[0]?.pageUrl) ??
    audit.captures[0];
  if (!draft)
    return (
      <section className="panel empty">
        <h2>
          {audit.evidence.length
            ? "Ready for your review."
            : audit.status === "CANCELLED"
              ? "You cancelled this audit."
              : audit.status === "FAILED"
                ? "This audit failed."
                : "Checking the website…"}
        </h2>
        <p>
          {audit.evidence.length
            ? "The explanations are missing. You can add a finding yourself."
            : ["FAILED", "CANCELLED"].includes(audit.status)
              ? audit.status === "FAILED" && audit.error
                ? audit.error.message
                : "You can start a new version."
              : "Follow it in the timeline."}
        </p>
        {audit.evidence.length > 0 && (
          <button
            className="primary"
            onClick={() => manual(manualFrom(audit.evidence[0], 0))}
          >
            Add a finding
          </button>
        )}
      </section>
    );
  const change = (key: keyof Finding, value: unknown) =>
    setDrafts({ ...drafts, [draft.id]: { ...draft, [key]: value } });
  return (
    <>
      <div className="review-summary">
        <div
          className="score-ring"
          style={
            { "--score": `${audit.score.total ?? 0}%` } as React.CSSProperties
          }
        >
          <strong>{audit.score.total ?? "—"}</strong>
          <small>/ 100</small>
        </div>
        <div>
          <h2>Website score</h2>
          <span className="muted">
            {audit.evidence.length} checks · {audit.captures.length}{" "}
            {audit.captures.length === 1 ? "page" : "pages"} ·{" "}
            {Math.round(audit.score.coverage * 100)}% of categories measured
          </span>
        </div>
        <div className="review-count">
          <strong>
            {
              audit.findings.filter((f: Finding) => f.approval === "APPROVED")
                .length
            }
            <small> / {audit.findings.length}</small>
          </strong>
          <span>findings approved</span>
        </div>
      </div>
      <details className="score-details">
        <summary>See how it was scored</summary>
        <div className="score-categories">
          {audit.score.breakdown.map((c: any) => (
            <article key={c.category}>
              <strong>
                {c.category} <b>{c.score ?? "—"}/100</b>
              </strong>
              <meter min="0" max="100" value={c.score ?? 0} />
              <p>{c.formula}</p>
              <small>
                {c.deductions.length} deductions ·{" "}
                {Math.round(c.confidence * 100)}% confidence
              </small>
              {c.deductions.map((d: any) => (
                <p className="fine" key={d.evidenceId}>
                  {d.check}: −{d.points} · {d.evidenceId.slice(0, 8)}
                </p>
              ))}
            </article>
          ))}
        </div>
      </details>
      <div className="review-layout">
        <aside className="finding-list" aria-label="Findings">
          <div className="section-title">
            <p className="eyebrow">FINDINGS</p>
            <select
              aria-label="Filter finding approval"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {["ALL", "PENDING", "APPROVED", "REJECTED", "EDITED"].map((x) => (
                <option key={x} value={x}>
                  {label(x)}
                </option>
              ))}
            </select>
          </div>
          {audit.findings
            .filter((f: Finding) => filter === "ALL" || f.approval === filter)
            .map((f: Finding, i: number) => (
              <button
                key={f.id}
                className={
                  "finding-item " + (f.id === draft.id ? "selected" : "")
                }
                onClick={() => setSelected(f.id)}
              >
                <span className="finding-number">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div>
                  <span className="fine">{f.category}</span>
                  <strong>{f.title}</strong>
                  <Badge value={f.approval} />
                  {unsaved(f) && <span className="fine"> Not saved</span>}
                </div>
              </button>
            ))}
          <button
            className="text-button add-manual"
            disabled={busy}
            onClick={() =>
              manual(
                manualFrom(refs[0] ?? audit.evidence[0], audit.findings.length),
              )
            }
          >
            ＋ Add finding
          </button>
        </aside>
        <div className="review-main">
          <section className="evidence-pane">
            <div className="section-title">
              <p className="eyebrow">SCREENSHOT</p>
              <div className="segmented">
                {["desktop", "mobile"].map((v) => (
                  <button
                    className={viewport === v ? "active" : ""}
                    key={v}
                    onClick={() => setViewport(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>
            <div className="browser-frame">
              <div className="browser-bar">
                <i />
                <i />
                <i />
                <span>{refs[0]?.pageUrl ?? audit.prospect.website}</span>
                <a
                  href={
                    capture
                      ? "/api/artifacts/" + capture.screenshots[viewport]
                      : undefined
                  }
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Open full screenshot"
                >
                  ↗
                </a>
              </div>
              {capture && (
                <div
                  className={"screenshot " + viewport}
                  tabIndex={0}
                  role="region"
                  aria-label="Screenshot"
                >
                  <img
                    src={"/api/artifacts/" + capture.screenshots[viewport]}
                    alt={`${viewport} evidence capture for the selected finding`}
                  />
                </div>
              )}
            </div>
            <div className="evidence-cards">
              {refs.map((e: Evidence) => (
                <article key={e.id}>
                  <div>
                    <span className="evidence-tag">
                      EVIDENCE {e.id.slice(0, 8)}
                    </span>
                    <Badge value={e.kind} />
                  </div>
                  <strong>{e.observed}</strong>
                  <p>{e.expected}</p>
                  <small>
                    {e.tool} {e.toolVersion} · {Math.round(e.confidence * 100)}%
                    confidence
                  </small>
                </article>
              ))}
            </div>
          </section>
          <section className="interpretation">
            <div className="section-title">
              <p className="eyebrow">YOUR EDIT</p>
              <Badge value={draft.approval} />
            </div>
            <label>
              Finding title
              <input
                value={draft.title}
                onChange={(e) => change("title", e.target.value)}
                maxLength={180}
              />
            </label>
            <div className="form-grid">
              <label>
                Severity
                <select
                  value={draft.severity}
                  onChange={(e) => change("severity", e.target.value)}
                >
                  {["info", "low", "medium", "high"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Effort
                <select
                  value={draft.effort}
                  onChange={(e) => change("effort", e.target.value)}
                >
                  {["Small", "Medium", "Large", "Needs scoping"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              What we found
              <textarea
                value={draft.explanation}
                onChange={(e) => change("explanation", e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              Why it matters
              <textarea
                value={draft.businessRelevance}
                onChange={(e) => change("businessRelevance", e.target.value)}
                maxLength={1000}
              />
            </label>
            <label>
              What to do
              <textarea
                value={draft.recommendation}
                onChange={(e) => change("recommendation", e.target.value)}
                maxLength={2000}
              />
            </label>
            <label>
              Your notes
              <textarea
                value={draft.reviewerNotes}
                onChange={(e) => change("reviewerNotes", e.target.value)}
                placeholder="Add a note."
                maxLength={2000}
              />
            </label>
            <label>
              Display order
              <input
                type="number"
                min="0"
                max="10000"
                value={draft.order}
                onChange={(e) => change("order", Number(e.target.value))}
              />
            </label>
            <p className="fine">
              {draft.aiGenerated ? "Written from a template" : "Written by you"}{" "}
              · Revision {draft.revision}. Old versions are kept.
            </p>
            <div className="review-actions">
              <button
                className="primary"
                disabled={busy}
                onClick={() => save(draft, "APPROVED")}
              >
                ✓ Approve finding
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => save(draft, "EDITED")}
              >
                Save revision
              </button>
              <button
                className="text-button danger"
                disabled={busy}
                onClick={() => save(draft, "REJECTED")}
              >
                Reject
              </button>
            </div>
            <button
              className="text-button history-toggle"
              onClick={() => void revisions(draft.id).then(setHistory)}
            >
              View revision history
            </button>
            {history.map((r) => (
              <details key={r.revision}>
                <summary>
                  Revision {r.revision} · {label(r.approval)}
                </summary>
                <p>{r.data.explanation}</p>
                <p>{r.data.recommendation}</p>
              </details>
            ))}
          </section>
        </div>
      </div>
    </>
  );
}
function manualFrom(e: Evidence, order: number): FindingInput {
  return {
    title: "Manual review: " + e.check,
    category: e.category,
    severity: e.severity,
    confidence: e.confidence,
    explanation: `Recorded observation: ${e.observed}.`,
    businessRelevance: "Check how much this matters.",
    recommendation: `Review the referenced evidence. ${e.expected}.`,
    effort: "Needs scoping",
    evidenceIds: [e.id],
    assumptions: ["Written by hand. Please check it."],
    aiGenerated: false,
    reviewerNotes: "",
    order,
  };
}
function EvidenceExplorer({
  evidence,
  findings,
}: {
  evidence: Evidence[];
  findings: Finding[];
}) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const choices: Record<string, string[]> = {
    category: [...categories],
    severity: ["info", "low", "medium", "high"],
    pageUrl: [...new Set(evidence.map((e) => e.pageUrl))],
    tool: [...new Set(evidence.map((e) => e.tool))],
    confidence: ["High (≥90%)", "Review (<90%)"],
    usage: ["Used in findings", "Unused"],
  };
  const filtered = evidence.filter((e) =>
    Object.entries(filters).every(
      ([k, v]) =>
        !v ||
        (k === "confidence"
          ? v.startsWith("High")
            ? e.confidence >= 0.9
            : e.confidence < 0.9
          : k === "usage"
            ? findings.some((f) => f.evidenceIds.includes(e.id)) ===
              (v === "Used in findings")
            : e[k as keyof Evidence] === v),
    ),
  );
  return (
    <section className="panel">
      <div className="section-title">
        <div>
          <h2>Evidence</h2>
        </div>
        <span>
          {filtered.length} / {evidence.length}
        </span>
      </div>
      <div className="filter-bar">
        {Object.entries(choices).map(([key, options]) => (
          <label key={key}>
            {key === "pageUrl" ? "Page" : key}
            <select
              aria-label={key}
              value={filters[key] ?? ""}
              onChange={(e) =>
                setFilters({ ...filters, [key]: e.target.value })
              }
            >
              <option value="">All</option>
              {options.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="evidence-table">
        {filtered.map((e) => (
          <details key={e.id}>
            <summary>
              <span className={"check-result " + (e.passed ? "pass" : "fail")}>
                {e.passed ? "✓" : "!"}
              </span>
              <span>
                <strong>{e.check}</strong>
                <small>
                  {e.category} · {new URL(e.pageUrl).pathname}
                </small>
              </span>
              <Badge value={e.severity} />
              <span className="observed">{e.observed}</span>
              <span className="confidence">
                {Math.round(e.confidence * 100)}%
              </span>
            </summary>
            <div className="evidence-detail">
              <p>
                <b>Expected:</b> {e.expected}
              </p>
              <p>
                <b>Method:</b> {e.method}
              </p>
              <p>
                <b>Tool:</b> {e.tool} {e.toolVersion} · {e.timestamp}
              </p>
              <p>
                <b>Scoring:</b> {e.deduction} category points deducted ·{" "}
                {e.kind}
              </p>
              <p className="mono">{e.id}</p>
              {e.artifact && (
                <a
                  href={"/api/artifacts/" + e.artifact}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open referenced capture ↗
                </a>
              )}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
function ReportEditor({
  audit,
  busy,
  api,
  act,
  onFinalized,
}: {
  audit: any;
  busy: boolean;
  api: (u: string, m?: string, d?: unknown) => Promise<any>;
  act: (f: () => Promise<void>) => Promise<void>;
  onFinalized: () => Promise<void>;
}) {
  const approved = audit.findings.filter(
    (f: Finding) => f.approval === "APPROVED",
  );
  const [summary, setSummary] = useState(
      `We checked the ${audit.prospect.businessName} website and found a few things worth fixing. The approved findings are listed below, with the evidence for each.`,
    ),
    [included, setIncluded] = useState<string[]>([]),
    [sections, setSections] = useState<string[]>([...reportSections]),
    [screenshot, setScreenshot] = useState(
      audit.captures[0]?.screenshots.desktopFold ?? "",
    ),
    [reportId, setReportId] = useState(audit.reports[0]?.id ?? ""),
    [outreach, setOutreach] = useState<any>(null),
    [outreachHistory, setOutreachHistory] = useState<any[]>([]);
  useEffect(() => {
    setIncluded(approved.map((f: Finding) => f.id));
  }, [audit.id, approved.map((f: Finding) => f.id).join(",")]);
  useEffect(() => {
    if (!reportId) return;
    let current = true;
    void act(async () => {
      const rows = await api(`reports/${reportId}/outreach`);
      if (!current) return;
      setOutreach({ ...rows[0]?.data, revision: rows[0]?.revision });
      setOutreachHistory(rows);
    });
    return () => {
      current = false;
    };
    // `act` is new on every render; only another report needs another draft.
  }, [reportId, api]);
  function move(i: number, delta: number) {
    const copy = [...sections];
    [copy[i], copy[i + delta]] = [copy[i + delta], copy[i]];
    setSections(copy);
  }
  return (
    <>
      <div className="report-layout">
        <section className="panel">
          <h2>Build the proposal</h2>
          <label>
            Summary
            <textarea
              className="large-text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={3000}
            />
          </label>
          <fieldset>
            <legend>Approved findings to include ({approved.length})</legend>
            {approved.length ? (
              approved.map((f: Finding) => (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={included.includes(f.id)}
                    onChange={(e) =>
                      setIncluded(
                        e.target.checked
                          ? [...included, f.id]
                          : included.filter((id) => id !== f.id),
                      )
                    }
                  />
                  {f.title}
                </label>
              ))
            ) : (
              <p className="notice">Approve at least one finding first.</p>
            )}
          </fieldset>
          <label>
            Cover screenshot
            <select
              value={screenshot}
              onChange={(e) => setScreenshot(e.target.value)}
            >
              <option value="">No screenshot</option>
              {audit.captures.flatMap((c: any) =>
                Object.entries(c.screenshots).map(([name, p]) => (
                  <option key={p as string} value={p as string}>
                    {new URL(c.finalUrl).pathname} · {name}
                  </option>
                )),
              )}
            </select>
          </label>
          <p className="eyebrow">SECTION ORDER</p>
          <ol className="section-order">
            {sections.map((s, i) => (
              <li key={s}>
                <span>
                  {String(i + 1).padStart(2, "0")} / {s}
                </span>
                <div>
                  <button
                    aria-label={`Move ${s} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={`Move ${s} down`}
                    disabled={i === sections.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </button>
                </div>
              </li>
            ))}
          </ol>
          <button
            className="primary"
            disabled={busy || !included.length}
            onClick={() =>
              void act(async () => {
                const r = await api(`audits/${audit.id}/reports`, "POST", {
                  summary,
                  findingIds: included,
                  sections,
                  screenshot: screenshot || null,
                });
                setReportId(r.id);
                await onFinalized();
              })
            }
          >
            Create PDF ↗
          </button>
          <p className="fine">
            This saves a fixed version. To change it later, create a new one.
          </p>
        </section>
        <section className="report-preview">
          <div className="section-title">
            <p className="eyebrow">PREVIEW</p>
            {reportId && (
              <a
                href={`/api/reports/${reportId}/html`}
                target="_blank"
                rel="noreferrer"
              >
                Open full report ↗
              </a>
            )}
          </div>
          {reportId ? (
            <iframe
              title="Report preview"
              src={`/api/reports/${reportId}/html`}
            />
          ) : (
            <div className="report-placeholder">
              <span className="monogram">ac↗</span>
              <h2>
                Your proposal
                <br />
                will show here.
              </h2>
              <p>Approve findings, then create the PDF.</p>
            </div>
          )}
          <div className="version-list">
            {audit.reports.map((r: any) => (
              <div key={r.id}>
                <button
                  className="text-button"
                  onClick={() => setReportId(r.id)}
                >
                  Report v{r.version} · {date(r.created_at)}
                </button>
                <Badge value={r.pdf_status} />
                {r.pdf_status === "READY" && (
                  <a
                    className="secondary small"
                    href={`/api/reports/${r.id}/pdf`}
                  >
                    Download PDF ↓
                  </a>
                )}
                {r.pdf_status === "FAILED" && (
                  <button
                    className="secondary small"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api(`reports/${r.id}/pdf`, "POST", {});
                        await onFinalized();
                      })
                    }
                  >
                    Try again
                  </button>
                )}
                {r.pdf_error && <p className="fine">{r.pdf_error.message}</p>}
              </div>
            ))}
          </div>
        </section>
      </div>
      {outreach && (
        <section className="panel outreach">
          <div className="section-title">
            <div>
              <h2>Email draft</h2>
            </div>
            <Badge value="DRAFT ONLY" />
          </div>
          <p className="fine">
            Uses approved findings only. Nothing is sent for you.
          </p>
          <label>
            Subject
            <input
              value={outreach.subject}
              onChange={(e) =>
                setOutreach({ ...outreach, subject: e.target.value })
              }
            />
          </label>
          <label>
            Message
            <textarea
              aria-label="Message"
              value={outreach.message}
              onChange={(e) =>
                setOutreach({ ...outreach, message: e.target.value })
              }
            />
          </label>
          <div className="review-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const r = await api(`reports/${reportId}/outreach`, "POST", {
                    subject: outreach.subject,
                    message: outreach.message,
                    revision: outreach.revision,
                  });
                  setOutreach({ ...outreach, revision: r.revision });
                  setOutreachHistory(await api(`reports/${reportId}/outreach`));
                })
              }
            >
              Save revision
            </button>
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                void act(async () => {
                  const r = await api(`reports/${reportId}/outreach`, "POST", {
                    subject: outreach.subject,
                    message: outreach.message,
                    revision: outreach.revision,
                    exported: true,
                  });
                  setOutreach({ ...outreach, revision: r.revision });
                  const blob = new Blob(
                    [`Subject: ${outreach.subject}\n\n${outreach.message}`],
                    { type: "text/plain" },
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "outreach-draft.txt";
                  a.click();
                  URL.revokeObjectURL(url);
                })
              }
            >
              Export text draft ↓
            </button>
          </div>
          <details>
            <summary>
              {outreachHistory.length} saved version
              {outreachHistory.length === 1 ? "" : "s"}
            </summary>
            {outreachHistory.map((r) => (
              <div key={r.id}>
                <strong>Revision {r.revision}</strong>
                <pre>{r.data.message}</pre>
              </div>
            ))}
          </details>
        </section>
      )}
    </>
  );
}
function SettingsForm({
  value,
  busy,
  save,
}: {
  value: Settings;
  busy: boolean;
  save: (s: Settings) => void;
}) {
  const [draft, setDraft] = useState(value);
  const set = (key: keyof Settings, v: unknown) =>
    setDraft({ ...draft, [key]: v });
  const total = Object.values(draft.weights).reduce((a, b) => a + b, 0);
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Settings</h1>
          <p>Your details, scoring and limits.</p>
        </div>
      </div>
      <form
        className="settings-grid"
        onSubmit={(e) => {
          e.preventDefault();
          save({
            ...draft,
            services: draft.services.map((s) => s.trim()).filter(Boolean),
          });
        }}
      >
        <section className="panel">
          <h2>Brand & contact</h2>
          <div className="form-grid">
            {(
              ["displayName", "businessName", "email", "portfolioUrl"] as const
            ).map((k) => (
              <label key={k}>
                {
                  {
                    displayName: "Display name",
                    businessName: "Business name",
                    email: "Email",
                    portfolioUrl: "Portfolio URL",
                  }[k]
                }
                <input
                  value={draft[k]}
                  onChange={(e) => set(k, e.target.value)}
                  type={
                    k === "email"
                      ? "email"
                      : k === "portfolioUrl"
                        ? "url"
                        : "text"
                  }
                  required={k !== "portfolioUrl"}
                />
              </label>
            ))}
          </div>
          <label>
            Brand color
            <input
              type="color"
              value={draft.brandColor}
              onChange={(e) => set("brandColor", e.target.value)}
            />
          </label>
          <label>
            Service catalogue (one per line)
            <textarea
              value={draft.services.join("\n")}
              onChange={(e) => set("services", e.target.value.split("\n"))}
            />
          </label>
          <label>
            Report disclaimer
            <textarea
              value={draft.disclaimer}
              onChange={(e) => set("disclaimer", e.target.value)}
              minLength={20}
            />
          </label>
          <button className="primary" disabled={busy || total !== 100}>
            Save settings
          </button>
          {total !== 100 && (
            <p className="fine" role="status">
              The scoring weights add up to {total}. Make them 100 to save.
            </p>
          )}
        </section>
        <div>
          <section className="panel">
            <h2>Scoring weights</h2>
            <p className="fine">The total must be 100.</p>
            {categories.map((c) => (
              <label className="weight-row" key={c}>
                {c}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={draft.weights[c]}
                  onChange={(e) =>
                    set("weights", {
                      ...draft.weights,
                      [c]: Number(e.target.value),
                    })
                  }
                />
              </label>
            ))}
            <p>
              Total: <strong>{total} / 100</strong>
            </p>
          </section>
          <section className="panel settings-limits">
            <h2>Limits & provider</h2>
            {(
              [
                ["maxPages", "Pages per audit", 1, 4, 1],
                ["maxRequests", "Requests per audit", 10, 100, 1],
                ["timeoutMs", "Time limit in seconds", 10, 120, 1000],
              ] as const
            ).map(([k, name, min, max, unit]) => (
              <label key={k}>
                {name}
                <input
                  type="number"
                  min={min}
                  max={max}
                  value={draft.limits[k] / unit}
                  onChange={(e) =>
                    set("limits", {
                      ...draft.limits,
                      [k]: Number(e.target.value) * unit,
                    })
                  }
                />
              </label>
            ))}
            <div className="notice">
              <strong>Templates · Ready</strong>
              <p>No paid account needed.</p>
            </div>
          </section>
        </div>
      </form>
    </>
  );
}
