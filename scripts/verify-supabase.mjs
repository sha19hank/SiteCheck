// Read-only Supabase schema, RLS, and RPC verification script (never prints secrets)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const envPath = path.join(ROOT, ".env.local");
if (!fs.existsSync(envPath)) {
  console.error("Missing .env.local");
  process.exit(1);
}

const env = {};
for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !anonKey || !serviceKey) {
  console.error("Missing one of NEXT_PUBLIC_SUPABASE_URL / ANON_KEY / SERVICE_ROLE_KEY");
  process.exit(1);
}

console.log(`Target: ${new URL(url).host}\n`);

const tables = [
  "audits",
  "user_profiles",
  "payments",
  "email_leads",
  "webhook_events",
  "jobs",
  "findings",
  "sites",
  "audit_pages",
  "report_access",
  "subscriptions",
  "usage_ledger",
  "recent_audits",
];

console.log("=== 1. Service-role table/view read check ===");
let allTablesOk = true;
for (const t of tables) {
  const res = await fetch(`${url}/rest/v1/${t}?select=*&limit=1`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const ok = res.status === 200;
  if (!ok) allTablesOk = false;
  console.log(`  ${ok ? "OK" : "FAIL"}  ${t.padEnd(18)} HTTP ${res.status}`);
}

console.log("\n=== 2. Anon RLS lockdown check (expect 0 rows or 401/403) ===");
const lockedTables = ["audits", "payments", "email_leads", "jobs", "usage_ledger", "subscriptions", "webhook_events"];
for (const t of lockedTables) {
  const res = await fetch(`${url}/rest/v1/${t}?select=*&limit=5`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  });
  const body = res.status === 200 ? await res.json() : null;
  const exposedRows = Array.isArray(body) ? body.length : 0;
  console.log(`  ${exposedRows === 0 ? "OK" : "WARN"}  ${t.padEnd(18)} HTTP ${res.status} (rows visible to anon: ${exposedRows})`);
}

console.log("\n=== 3. Queue RPC check (read-only dry call with nonexistent job_id) ===");
const rpcRes = await fetch(`${url}/rest/v1/rpc/fail_job`, {
  method: "POST",
  headers: {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    p_job_id: "00000000-0000-0000-0000-000000000000",
    p_worker_id: "verify-script",
    p_error: "dry-run",
    p_retry_delay_seconds: 0,
  }),
});
const rpcText = await rpcRes.text();
console.log(`  ${rpcRes.status === 200 ? "OK" : "FAIL"}  fail_job           HTTP ${rpcRes.status} -> ${rpcText}`);

console.log(`\nResult: ${allTablesOk && rpcRes.status === 200 ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED"}`);
if (!allTablesOk || rpcRes.status !== 200) process.exit(1);
