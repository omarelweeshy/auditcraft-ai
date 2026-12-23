"use client";
import { useRef, useState } from "react";
import Shell from "../shell";
import { checkHtml, looksLikeHtml, type Result } from "./rules";
import { samplePage } from "./sample";

const maxSize = 3_000_000;

export default function CheckPage() {
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [kept, setKept] = useState<Record<string, boolean>>({});
  const [fixes, setFixes] = useState<Record<string, string>>({});
  const [client, setClient] = useState("");
  const [you, setYou] = useState("");
  const [price, setPrice] = useState("");
  const [notice, setNotice] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  function run(code: string) {
    if (!looksLikeHtml(code)) {
      setError(
        "This does not look like page code. It should start with <html>.",
      );
      return;
    }
    if (code.length > maxSize) {
      setError("This page is too big. The limit is 3 MB.");
      return;
    }
    setError("");
    const next = checkHtml(code);
    setResult(next);
    setFixes({});
    setKept(
      Object.fromEntries(
        next.checks.filter((x) => !x.passed).map((x) => [x.id, true]),
      ),
    );
    setNotice("");
    setTimeout(() => heading.current?.focus(), 0);
  }
  async function open(file: File | undefined) {
    if (!file) return;
    if (file.size > maxSize) {
      setError("This file is too big. The limit is 3 MB.");
      return;
    }
    const code = await file.text();
    setHtml(code);
    run(code);
  }

  const issues = result?.checks.filter((x) => !x.passed) ?? [];
  const passed = result?.checks.filter((x) => x.passed) ?? [];
  const chosen = issues.filter((x) => kept[x.id]);
  const fix = (id: string, fallback: string) => fixes[id] ?? fallback;

  async function copy() {
    if (!result) return;
    const text = [
      `${client || result.title}: ${result.total}/100`,
      "",
      ...chosen.flatMap((x, i) => [
        `${i + 1}. ${x.title}`,
        x.problem,
        `Fix: ${fix(x.id, x.fix)}`,
        "",
      ]),
      ...(price ? [`Price: ${price}`] : []),
      ...(you ? [you] : []),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text.trim());
      setNotice("Copied.");
    } catch {
      setNotice("Your browser blocked copying. Save it as a PDF instead.");
    }
  }

  return (
    <Shell page="check" crumb="Check your page">
      <div className="screen">
        <div className="hero">
          <div>
            <h1>Check your page</h1>
            <p className="intro">
              Paste the code of a page and see what to fix. It stays in your
              browser and is never uploaded.
            </p>
          </div>
          {result && (
            <div className="score" aria-label={`Score ${result.total} of 100`}>
              <span>
                {result.total}
                <small>/100</small>
              </span>
              <p>Page score</p>
              <small>From {result.checks.length} checks</small>
            </div>
          )}
        </div>
        <section className="paste" aria-label="Your page">
          <ol>
            <li>Open the page on a computer.</li>
            <li>Press Ctrl + U to see its code.</li>
            <li>Copy everything and paste it here.</li>
          </ol>
          <label>
            Page code
            <textarea
              value={html}
              spellCheck={false}
              dir="ltr"
              placeholder="<!doctype html>"
              aria-describedby={error ? "paste-error" : undefined}
              onChange={(e) => setHtml(e.target.value)}
            />
          </label>
          {error && (
            <p className="error" id="paste-error" role="alert">
              {error}
            </p>
          )}
          <div className="paste-actions">
            <button
              className="primary"
              disabled={!html.trim()}
              onClick={() => run(html)}
            >
              Check it
            </button>
            <label className="secondary file">
              Open a file
              <input
                type="file"
                accept=".html,.htm,text/html"
                onChange={(e) => {
                  void open(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <button
              className="text-button"
              onClick={() => {
                setHtml(samplePage);
                run(samplePage);
              }}
            >
              Try a sample
            </button>
          </div>
        </section>
      </div>

      {result && (
        <>
          <div className="screen">
            <div className="category-grid">
              {result.breakdown.map((c) => (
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
            <div className="section-heading">
              <div>
                <h2 ref={heading} tabIndex={-1}>
                  {issues.length
                    ? `${issues.length} thing${issues.length === 1 ? "" : "s"} to fix`
                    : "Nothing to fix"}
                </h2>
                <p>
                  {issues.length
                    ? "Untick what you do not want in the proposal. You can edit each fix."
                    : "This page passed every check."}
                </p>
              </div>
            </div>
            <div className="findings">
              {issues.map((x) => (
                <article className="finding" key={x.id}>
                  <div className="finding-head">
                    <div>
                      <span className="eyebrow">{x.category}</span>
                      <h3>{x.title}</h3>
                    </div>
                    <label className="tick">
                      <input
                        type="checkbox"
                        checked={kept[x.id] ?? false}
                        aria-label={`Include ${x.title}`}
                        onChange={(e) =>
                          setKept((all) => ({
                            ...all,
                            [x.id]: e.target.checked,
                          }))
                        }
                      />
                      Include
                    </label>
                  </div>
                  <p>{x.problem}</p>
                  <p className="found">
                    Found: <strong>{x.found}</strong>
                  </p>
                  {x.examples.length > 0 && (
                    <ul className="code" dir="ltr">
                      {x.examples.map((code, i) => (
                        <li key={i}>
                          <code>{code}</code>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label>
                    What to do
                    <textarea
                      aria-label={`Fix for ${x.title}`}
                      value={fix(x.id, x.fix)}
                      maxLength={1000}
                      onChange={(e) =>
                        setFixes((all) => ({ ...all, [x.id]: e.target.value }))
                      }
                    />
                  </label>
                </article>
              ))}
            </div>
            <details className="passed">
              <summary>
                {passed.length} check{passed.length === 1 ? "" : "s"} passed
              </summary>
              <ul>
                {passed.map((x) => (
                  <li key={x.id}>
                    <strong>{x.title}</strong> {x.found}
                  </li>
                ))}
              </ul>
            </details>
            <section className="proposal-form" aria-label="Your proposal">
              <h2>Your proposal</h2>
              <div>
                <label>
                  Client
                  <input
                    value={client}
                    maxLength={120}
                    placeholder={result.title}
                    onChange={(e) => setClient(e.target.value)}
                  />
                </label>
                <label>
                  Your name and contact
                  <input
                    value={you}
                    maxLength={160}
                    onChange={(e) => setYou(e.target.value)}
                  />
                </label>
                <label>
                  Price
                  <input
                    value={price}
                    maxLength={80}
                    placeholder="Optional"
                    onChange={(e) => setPrice(e.target.value)}
                  />
                </label>
              </div>
              <div className="paste-actions">
                <button
                  className="primary"
                  disabled={!chosen.length}
                  onClick={() => window.print()}
                >
                  Save as PDF
                </button>
                <button
                  className="secondary"
                  disabled={!chosen.length}
                  onClick={copy}
                >
                  Copy as text
                </button>
                <span role="status" className="notice">
                  {notice}
                </span>
              </div>
              <p className="limits">
                This reads the page code only. It does not measure speed, and
                pages built by JavaScript may show less than visitors see.
              </p>
            </section>
          </div>

          <div className="print" aria-hidden="true">
            <h1>Website review: {client || result.title}</h1>
            <p>
              {new Date().toLocaleDateString("en-GB", {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
              {you && ` · ${you}`}
            </p>
            <p className="print-score">
              Score today: <strong>{result.total}/100</strong>
            </p>
            <table>
              <tbody>
                {result.breakdown.map((c) => (
                  <tr key={c.category}>
                    <td>{c.category}</td>
                    <td>{c.score}/100</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h2>What to fix</h2>
            {chosen.map((x, i) => (
              <section key={x.id}>
                <h3>
                  {i + 1}. {x.title}
                </h3>
                <p>{x.problem}</p>
                <p>
                  <strong>Fix:</strong> {fix(x.id, x.fix)}
                </p>
              </section>
            ))}
            {price && (
              <p className="print-price">
                Price: <strong>{price}</strong>
              </p>
            )}
            <p className="print-note">
              Based on the page code only. It does not measure speed or test
              security.
            </p>
          </div>
        </>
      )}
      <footer className="screen">
        AuditCraft AI <span>Website audits and proposals</span>
        <small>Nothing you paste leaves your browser</small>
      </footer>
    </Shell>
  );
}
