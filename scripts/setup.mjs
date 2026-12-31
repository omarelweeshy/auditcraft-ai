import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
if (existsSync(".env")) {
  console.log(".env already exists; preserved.");
  process.exit(0);
}
const password = randomBytes(18).toString("base64url");
// Below 49152: Windows hands blocks of the ports above that to Hyper-V, and Docker then cannot use them.
writeFileSync(
  ".env",
  `POSTGRES_PORT=45432\nREDIS_PORT=46379\nDATABASE_URL=postgresql://auditcraft:local-only@localhost:45432/auditcraft\nREDIS_URL=redis://localhost:46379\nAPP_URL=http://localhost:3100\nADMIN_PASSWORD=${password}\nSESSION_SECRET=${randomBytes(32).toString("hex")}\nWORKER_TOKEN=${randomBytes(32).toString("hex")}\nARTIFACT_DIR=./data/artifacts\nAI_PROVIDER=mock\n`,
  { mode: 0o600 },
);
console.log("Created ignored .env. Read ADMIN_PASSWORD locally to sign in.");
