/** Runs axe on every page and tab of the workspace, at desktop and phone size. Needs one finished audit. */
import { chromium } from "playwright";
import axe from "axe-core";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
try {
  process.loadEnvFile();
} catch {
  /* Runtime env. */
}
const base = process.env.APP_URL ?? "http://localhost:3100";
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
const context = await browser.newContext({
  viewport: { width: 1500, height: 1100 },
  reducedMotion: "reduce",
});
const page = await context.newPage();
const checked: { page: string; width: number; issues: unknown[] }[] = [];
async function check(name: string) {
  for (const width of [1500, 390]) {
    await page.setViewportSize({ width, height: width > 800 ? 1100 : 844 });
    await page.waitForTimeout(100);
    await page.addScriptTag({ content: axe.source });
    const results = await page.evaluate(() =>
      (window as unknown as { axe: typeof axe }).axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"],
        },
      }),
    );
    checked.push({
      page: name,
      width,
      issues: results.violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.map((n) => ({
          target: n.target,
          summary: n.failureSummary,
        })),
      })),
    });
  }
}
try {
  await page.goto(base);
  await page.getByLabel("Workspace password").waitFor();
  await check("sign in");
  await page.getByLabel("Workspace password").fill(process.env.ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Open workspace" }).click();
  await page.locator(".audit-row").first().waitFor();
  await check("overview");
  for (const place of ["prospects", "runs", "settings", "new"]) {
    await page.evaluate((p) => (location.hash = "/" + p), place);
    await page.waitForTimeout(300);
    await check(place);
  }
  const done = await page.evaluate(async () => {
    const { audits } = await (await fetch("/api/dashboard")).json();
    return audits.find(
      (a: { status: string; pending: string }) =>
        ["COMPLETE", "REVIEW_REQUIRED"].includes(a.status) &&
        Number(a.pending) > 0,
    )?.id;
  });
  assert.ok(done, "Run an audit first.");
  for (const tab of [
    "review",
    "evidence",
    "captures",
    "timeline",
    "report",
    "history",
  ]) {
    await page.evaluate(
      ([id, t]) => (location.hash = `/audit/${id}/${t}`),
      [done, tab],
    );
    await page.getByRole("tab", { selected: true }).waitFor();
    await page.waitForTimeout(500);
    await check("audit " + tab);
  }
  await writeFile(
    "output/ui-accessibility.json",
    JSON.stringify(checked, null, 2),
  );
  const bad = checked.filter((c) => c.issues.length);
  console.log(`${checked.length} views checked, ${bad.length} with issues.`);
  if (bad.length) {
    console.log(JSON.stringify(bad, null, 2));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
