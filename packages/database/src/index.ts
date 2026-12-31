import { Pool, type PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  defaultSettings,
  type Settings,
  type ProspectInput,
  type FindingInput,
  type Finding,
  type Evidence,
} from "../../core/src/model";
import { SafeError } from "../../core/src/security";
import { validateReviewed } from "../../core/src/provider";
import path from "node:path";
import { projectRoot } from "../../core/src/paths";
try {
  process.loadEnvFile(path.join(projectRoot(), ".env"));
} catch {
  /* Docker supplies environment. */
}
export const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  // Fail instead of waiting for ever when every connection is taken.
  connectionTimeoutMillis: 10000,
});
// An idle connection that breaks must not stop the program. The next query reports the problem.
db.on("error", () => console.error("Database connection lost; reconnecting."));
export async function transaction<T>(fn: (c: PoolClient) => Promise<T>) {
  const c = await db.connect();
  try {
    await c.query("BEGIN");
    const v = await fn(c);
    await c.query("COMMIT");
    return v;
  } catch (e) {
    // When the connection itself broke, the rollback fails too. Keep the first error.
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
/** Inside a transaction pass its client: waiting there for a second connection can block for ever. */
export async function settings(
  c: Pick<PoolClient, "query"> = db,
): Promise<Settings> {
  return (
    (await c.query("SELECT data FROM settings WHERE id=1")).rows[0]?.data ??
    defaultSettings
  );
}
/** Moves a prospect along, but never over a status that a person chose. */
export async function advanceProspect(
  c: Pick<PoolClient, "query">,
  id: string,
  status: "AUDITING" | "REVIEW_REQUIRED" | "REPORT_READY" | "PROPOSAL_READY",
) {
  await c.query(
    "UPDATE prospects SET status=$2,updated_at=now() WHERE id=$1 AND status NOT IN ('CONTACTED','WON','LOST','ARCHIVED')",
    [id, status],
  );
}
/** After an audit that failed or was cancelled, a prospect goes back to what its other audits say. */
export async function settleProspect(
  c: Pick<PoolClient, "query">,
  auditId: string,
) {
  await c.query(
    `UPDATE prospects p SET updated_at=now(),status=CASE
       WHEN EXISTS(SELECT 1 FROM audits a WHERE a.prospect_id=p.id AND a.status='COMPLETE') THEN 'REPORT_READY'
       WHEN EXISTS(SELECT 1 FROM audits a WHERE a.prospect_id=p.id AND a.status='REVIEW_REQUIRED') THEN 'REVIEW_REQUIRED'
       ELSE 'NEW' END
     WHERE p.id=(SELECT prospect_id FROM audits WHERE id=$1) AND p.status='AUDITING'
       AND NOT EXISTS(SELECT 1 FROM audits a WHERE a.prospect_id=p.id AND a.id<>$1 AND a.status NOT IN ('COMPLETE','REVIEW_REQUIRED','FAILED','CANCELLED'))`,
    [auditId],
  );
}
export async function createAudit(
  input: ProspectInput,
  key: string,
  rerunId?: string,
) {
  return transaction(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [key]);
    const existing = (
      await c.query("SELECT * FROM audits WHERE idempotency_key=$1", [key])
    ).rows[0];
    if (existing) return existing;
    const config = await settings(c);
    const prospectId = rerunId ?? randomUUID();
    if (rerunId) {
      if (
        !(
          await c.query("SELECT id FROM prospects WHERE id=$1 FOR UPDATE", [
            rerunId,
          ])
        ).rowCount
      )
        throw new SafeError("NOT_FOUND");
    } else
      await c.query("INSERT INTO prospects(id,data) VALUES($1,$2)", [
        prospectId,
        { ...input, domain: new URL(input.website).hostname },
      ]);
    const version = Number(
      (
        await c.query(
          "SELECT COALESCE(MAX(version),0)+1 AS n FROM audits WHERE prospect_id=$1",
          [prospectId],
        )
      ).rows[0].n,
    );
    const id = randomUUID();
    const run = (
      await c.query(
        "INSERT INTO audits(id,prospect_id,idempotency_key,version,config) VALUES($1,$2,$3,$4,$5) RETURNING *",
        [id, prospectId, key, version, { ...config, input }],
      )
    ).rows[0];
    await advanceProspect(c, prospectId, "AUDITING");
    await c.query(
      "INSERT INTO events(audit_id,stage,message) VALUES($1,'QUEUED','Audit saved. The worker will pick it up.')",
      [id],
    );
    return run;
  });
}
export async function cancelAudit(id: string) {
  return transaction(async (c) => {
    const row = (
      await c.query("SELECT status FROM audits WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (!row) throw new SafeError("NOT_FOUND");
    if (
      ["COMPLETE", "REVIEW_REQUIRED", "FAILED", "CANCELLED"].includes(
        row.status,
      )
    )
      return { cancelled: false };
    await c.query(
      "UPDATE audits SET cancelled=true,status='CANCELLED',completed_at=now() WHERE id=$1",
      [id],
    );
    await settleProspect(c, id);
    await c.query(
      "INSERT INTO events(audit_id,stage,message) VALUES($1,'CANCELLED','You cancelled this audit.')",
      [id],
    );
    return { cancelled: true };
  });
}
export async function addFinding(auditId: string, f: FindingInput) {
  return transaction(async (c) => {
    const row = (
      await c.query("SELECT status FROM audits WHERE id=$1 FOR UPDATE", [
        auditId,
      ])
    ).rows[0];
    if (!row) throw new SafeError("NOT_FOUND");
    if (!["REVIEW_REQUIRED", "COMPLETE"].includes(row.status))
      throw new SafeError("NOT_READY");
    validateReviewed(
      f,
      (
        await c.query("SELECT data FROM evidence WHERE audit_id=$1", [auditId])
      ).rows.map((r) => r.data),
    );
    const id = randomUUID();
    await c.query("INSERT INTO findings(id,audit_id,data) VALUES($1,$2,$3)", [
      id,
      auditId,
      f,
    ]);
    return { id };
  });
}
export async function loadAudit(id: string) {
  const a = (
    await db.query(
      "SELECT a.*,p.data AS prospect,p.status AS prospect_status FROM audits a JOIN prospects p ON p.id=a.prospect_id WHERE a.id=$1",
      [id],
    )
  ).rows[0];
  if (!a) throw new SafeError("NOT_FOUND");
  const [e, f, c, r, t] = await Promise.all([
    db.query("SELECT data FROM evidence WHERE audit_id=$1 ORDER BY id", [id]),
    db.query(
      "SELECT id,audit_id,data,approval,revision FROM findings WHERE audit_id=$1 ORDER BY (data->>'order')::int,id",
      [id],
    ),
    db.query("SELECT data FROM captures WHERE audit_id=$1", [id]),
    db.query(
      "SELECT r.id,r.version,r.created_at,a.status AS pdf_status,a.error AS pdf_error FROM reports r LEFT JOIN artifacts a ON a.report_id=r.id WHERE r.audit_id=$1 ORDER BY r.version DESC",
      [id],
    ),
    db.query(
      "SELECT stage,message,created_at FROM events WHERE audit_id=$1 ORDER BY id",
      [id],
    ),
  ]);
  return {
    ...a,
    evidence: e.rows.map((r) => r.data) as Evidence[],
    findings: f.rows.map((r) => ({
      ...r.data,
      id: r.id,
      auditId: r.audit_id,
      approval: r.approval,
      revision: r.revision,
    })) as Finding[],
    captures: c.rows.map((r) => r.data),
    reports: r.rows,
    events: t.rows,
  };
}
export async function editFinding(
  id: string,
  input: FindingInput,
  approval: Finding["approval"],
  expectedRevision: number,
) {
  return transaction(async (c) => {
    const initial = (
      await c.query("SELECT audit_id FROM findings WHERE id=$1", [id])
    ).rows[0];
    if (!initial) throw new SafeError("NOT_FOUND");
    await c.query("SELECT id FROM audits WHERE id=$1 FOR UPDATE", [
      initial.audit_id,
    ]);
    const row = (
      await c.query("SELECT * FROM findings WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (row.revision !== expectedRevision)
      throw new SafeError(
        "REVISION_CONFLICT",
        "This finding changed. Reload before saving.",
      );
    const evidence = (
      await c.query("SELECT data FROM evidence WHERE audit_id=$1", [
        row.audit_id,
      ])
    ).rows.map((r) => r.data);
    // A rejected finding never reaches a report, so its wording does not matter.
    if (approval !== "REJECTED") validateReviewed(input, evidence);
    await c.query(
      "INSERT INTO finding_revisions(finding_id,revision,data,approval) VALUES($1,$2,$3,$4)",
      [id, row.revision, row.data, row.approval],
    );
    // Not a comparison of JSON text: the database keeps the fields in its own order.
    const edited = !isDeepStrictEqual(row.data, { ...input });
    const finalApproval =
      edited && approval === "PENDING" ? "EDITED" : approval;
    await c.query(
      "UPDATE findings SET data=$2,approval=$3,revision=revision+1 WHERE id=$1",
      [id, input, finalApproval],
    );
    await c.query(
      "INSERT INTO events(audit_id,stage,message) VALUES($1,'REVIEW',$2)",
      [row.audit_id, `Finding saved as ${finalApproval.toLowerCase()}.`],
    );
    return { revision: row.revision + 1 };
  });
}
