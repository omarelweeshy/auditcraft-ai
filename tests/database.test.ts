// Runs in a schema of its own that is dropped at the end, so it never touches your audits.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { explain } from "../packages/core/src/provider";
import { reportSections } from "../packages/core/src/report";
import type { Evidence, ProspectInput } from "../packages/core/src/model";
try {
  process.loadEnvFile();
} catch {
  /* CI supplies the environment. */
}
const schema = "test_" + randomUUID().replaceAll("-", "").slice(0, 12);
const base =
  process.env.DATABASE_URL ??
  "postgresql://auditcraft:local-only@localhost:45432/auditcraft";
const admin = new Pool({
  connectionString: base,
  connectionTimeoutMillis: 3000,
});
const reachable = await admin.query(`CREATE SCHEMA ${schema}`).then(
  () => true,
  () => false,
);
if (process.env.CI && !reachable) throw new Error("CI needs the database.");
const url = new URL(base);
url.searchParams.set("options", `-c search_path=${schema}`);
process.env.DATABASE_URL = url.href;
const {
  db,
  createAudit,
  cancelAudit,
  addFinding,
  editFinding,
  loadAudit,
  advanceProspect,
  settleProspect,
} = await import("../packages/database/src/index");
const { finalizeReport, retryPdf } =
  await import("../packages/database/src/reports");
if (reachable)
  await db.query(
    await readFile(
      new URL("../packages/database/src/schema.sql", import.meta.url),
      "utf8",
    ),
  );
after(async () => {
  await db.end();
  if (reachable) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
  await admin.end();
});
const input: ProspectInput = {
  businessName: "Fieldwork Studio",
  website: "https://fixture.auditcraft.test/",
  industry: "",
  location: "",
  contactName: "",
  contactEmail: "",
  notes: "",
  services: [],
  depth: 1,
  responsibleUse: true,
  mode: "fixture",
  simulateFailure: false,
  simulateAiFailure: false,
};
const evidence = (auditId: string): Evidence => ({
  id: randomUUID(),
  auditId,
  pageUrl: input.website,
  category: "SEO",
  check: "Meta description",
  observed: "Missing",
  expected: "A descriptive meta description",
  severity: "medium",
  confidence: 1,
  method: "DOM",
  tool: "AuditCraft DOM",
  toolVersion: "1.0",
  timestamp: new Date().toISOString(),
  passed: false,
  deduction: 8,
  kind: "verified",
});
/** An audit that is ready for review, with one piece of evidence. */
async function reviewed(prospect?: string) {
  const audit = await createAudit(input, randomUUID(), prospect);
  const e = evidence(audit.id);
  await db.query("INSERT INTO evidence(id,audit_id,data) VALUES($1,$2,$3)", [
    e.id,
    audit.id,
    e,
  ]);
  await db.query("UPDATE audits SET status='REVIEW_REQUIRED' WHERE id=$1", [
    audit.id,
  ]);
  await advanceProspect(db, audit.prospect_id, "REVIEW_REQUIRED");
  return { audit, e };
}
const prospectStatus = async (id: string) =>
  (await db.query("SELECT status FROM prospects WHERE id=$1", [id])).rows[0]
    .status;
const databaseTest = (name: string, fn: () => Promise<void>) =>
  test(
    name,
    { skip: !reachable && "no database is running", timeout: 20000 },
    fn,
  );

databaseTest("more audits at once than there are connections", async () => {
  const audits = await Promise.all(
    Array.from({ length: 25 }, () => createAudit(input, randomUUID())),
  );
  assert.equal(new Set(audits.map((a) => a.id)).size, 25);
});
databaseTest("more findings at once than there are connections", async () => {
  const { audit, e } = await reviewed();
  const finding = { ...explain(e), aiGenerated: false };
  await Promise.all(
    Array.from({ length: 25 }, () => addFinding(audit.id, finding)),
  );
  assert.equal((await loadAudit(audit.id)).findings.length, 25);
});
databaseTest("the same request sent twice creates one audit", async () => {
  const key = randomUUID();
  const [a, b] = await Promise.all([
    createAudit(input, key),
    createAudit(input, key),
  ]);
  assert.equal(a.id, b.id);
});
databaseTest("only a real change marks a finding as edited", async () => {
  const { audit, e } = await reviewed();
  const { id } = await addFinding(audit.id, explain(e));
  const status = async () => (await loadAudit(audit.id)).findings[0].approval;
  await editFinding(id, explain(e), "PENDING", 1);
  assert.equal(await status(), "PENDING");
  await editFinding(
    id,
    { ...explain(e), recommendation: "Write two short sentences." },
    "PENDING",
    2,
  );
  assert.equal(await status(), "EDITED");
  await assert.rejects(editFinding(id, explain(e), "APPROVED", 2), {
    code: "REVISION_CONFLICT",
  });
});
databaseTest(
  "a badly worded finding can be rejected, not approved",
  async () => {
    const { audit, e } = await reviewed();
    const { id } = await addFinding(audit.id, explain(e));
    const wild = {
      ...explain(e),
      explanation: "This will increase sales by 40%",
    };
    await assert.rejects(editFinding(id, wild, "APPROVED", 1), {
      code: "UNSUPPORTED_CLAIM",
    });
    await editFinding(id, wild, "REJECTED", 1);
    assert.equal((await loadAudit(audit.id)).findings[0].approval, "REJECTED");
  },
);
databaseTest("cancelling frees the prospect and only counts once", async () => {
  const audit = await createAudit(input, randomUUID());
  assert.equal(await prospectStatus(audit.prospect_id), "AUDITING");
  assert.deepEqual(await cancelAudit(audit.id), { cancelled: true });
  assert.deepEqual(await cancelAudit(audit.id), { cancelled: false });
  assert.equal(await prospectStatus(audit.prospect_id), "NEW");
  const { events } = await loadAudit(audit.id);
  assert.equal(
    events.filter((x: { stage: string }) => x.stage === "CANCELLED").length,
    1,
  );
  await assert.rejects(cancelAudit(randomUUID()), { code: "NOT_FOUND" });
});
databaseTest(
  "a failed new version leaves the earlier result in place",
  async () => {
    const { audit } = await reviewed();
    const [second, third] = [
      await createAudit(input, randomUUID(), audit.prospect_id),
      await createAudit(input, randomUUID(), audit.prospect_id),
    ];
    assert.equal(await prospectStatus(audit.prospect_id), "AUDITING");
    await db.query("UPDATE audits SET status='FAILED' WHERE id=$1", [
      second.id,
    ]);
    await settleProspect(db, second.id);
    // The third one is still running.
    assert.equal(await prospectStatus(audit.prospect_id), "AUDITING");
    await cancelAudit(third.id);
    assert.equal(await prospectStatus(audit.prospect_id), "REVIEW_REQUIRED");
  },
);
databaseTest("a status you chose is not overwritten", async () => {
  const { audit, e } = await reviewed();
  await db.query("UPDATE prospects SET status='WON' WHERE id=$1", [
    audit.prospect_id,
  ]);
  const { id } = await addFinding(audit.id, explain(e));
  await editFinding(id, explain(e), "APPROVED", 1);
  await finalizeReport(audit.id, {
    summary: "A short summary of the audit.",
    findingIds: [id],
    sections: [...reportSections],
    screenshot: null,
  });
  await createAudit(input, randomUUID(), audit.prospect_id);
  assert.equal(await prospectStatus(audit.prospect_id), "WON");
});
databaseTest("a failed PDF can be tried again as a new job", async () => {
  const { audit, e } = await reviewed();
  const { id } = await addFinding(audit.id, explain(e));
  await editFinding(id, explain(e), "APPROVED", 1);
  const report = await finalizeReport(audit.id, {
    summary: "A short summary of the audit.",
    findingIds: [id],
    sections: [...reportSections],
    screenshot: null,
  });
  const artifact = async () =>
    (
      await db.query(
        "SELECT id,status,error FROM artifacts WHERE report_id=$1",
        [report.id],
      )
    ).rows[0];
  const before = await artifact();
  assert.deepEqual(await retryPdf(report.id), { queued: false });
  await db.query("UPDATE artifacts SET status='FAILED',error=$2 WHERE id=$1", [
    before.id,
    { code: "PDF_FAILED", message: "" },
  ]);
  assert.deepEqual(await retryPdf(report.id), { queued: true });
  const after = await artifact();
  assert.notEqual(after.id, before.id);
  assert.deepEqual([after.status, after.error], ["QUEUED", null]);
});
