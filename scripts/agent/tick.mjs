#!/usr/bin/env node
/**
 * The schedule's tick (P8-T25, D10). Run every 30 minutes by Windows Task Scheduler (tick.ps1) or
 * macOS launchd (tick.sh). It costs nothing when there is no work:
 *
 *   1. takes a lock (logs/agent/tick.lock) so two ticks on this computer never overlap;
 *   2. counts the open requests in the queue (a database read, no Claude);
 *   3. records the check (agent_record_check), which the CRM shows as "last check";
 *   4. only when there is work, and no other computer's session is still running, starts
 *      `claude -p "/process-queue"` headless with the skill's tools, stopped after --max-minutes;
 *   5. records how the session ended. Everything goes to logs/agent/<date>.log.
 *   Every tick also delivers approved company posts (scripts/agent/deliver.mjs, P8-T26), sends
 *   the emails that are due (scripts/email/send.mjs, P8-T22) and, once a night, backs up the company
 *   folders to R2 (scripts/backup/backup.mjs, P8-T27).
 *
 *   node --env-file=workers/.env scripts/agent/tick.mjs [--dry-run] [--max-minutes 120]
 *
 * Claude Code is found from CLAUDE_BIN (workers/.env), else `claude` on the PATH, else the newest
 * VS Code extension copy. It runs signed in as this computer's Claude user (the owner's subscription).
 */
import { spawn, spawnSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, hostname } from "node:os";
import { join } from "node:path";
import { runBackups } from "../backup/backup.mjs";
import { sendEmails } from "../email/send.mjs";
import { runDeliveries } from "./deliver.mjs";
import { api, REPO, rpc } from "../html/lib.mjs";

const argv = process.argv.slice(2);
const DRY = argv.includes("--dry-run");
const MAX_MIN = Number(argv[argv.indexOf("--max-minutes") + 1]) || 120;
const HOST = (process.env.AGENT_HOST ?? hostname()).slice(0, 80);
const LOGS = join(REPO, "logs", "agent");
const LOCK = join(LOGS, "tick.lock");
mkdirSync(LOGS, { recursive: true });
const logFile = join(LOGS, `${new Date().toISOString().slice(0, 10)}.log`);
const log = (msg) => {
  const line = `${new Date().toISOString()} [${HOST}] ${msg}\n`;
  appendFileSync(logFile, line);
  process.stdout.write(line);
};

/** The tools the session may use (the process-queue skill's commands, files, no web, no images). */
export const ALLOWED_TOOLS = [
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  "Skill",
  "Bash(node --env-file=workers/.env scripts/agent/*)",
  "Bash(node --env-file=workers/.env scripts/ideas/feedback.mjs *)",
  "Bash(node --env-file=workers/.env scripts/html/publish-html.mjs *)",
  "Bash(node --env-file=workers/.env scripts/brand/mirror-kit.mjs *)",
  "Bash(ls *)",
  "Bash(mkdir *)",
];

function findClaude() {
  const fromEnv = process.env.CLAUDE_BIN;
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const which = spawnSync(process.platform === "win32" ? "where" : "which", ["claude"], {
    encoding: "utf8",
  });
  if (which.status === 0 && which.stdout.trim()) return which.stdout.trim().split(/\r?\n/)[0];
  const ext = join(homedir(), ".vscode", "extensions");
  if (existsSync(ext)) {
    const bin = process.platform === "win32" ? "claude.exe" : "claude";
    const found = readdirSync(ext)
      .filter((d) => d.startsWith("anthropic.claude-code-"))
      .map((d) => join(ext, d, "resources", "native-binary", bin))
      .filter((f) => existsSync(f))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    if (found[0]) return found[0];
  }
  return null;
}

// 1. Lock (a lock older than the longest session + 10 minutes is left over from a crash).
if (existsSync(LOCK)) {
  const { pid, at } = JSON.parse(readFileSync(LOCK, "utf8") || "{}");
  let alive = false;
  try {
    process.kill(pid, 0);
    alive = true;
  } catch {
    alive = false;
  }
  if (alive && Date.now() - new Date(at).getTime() < (MAX_MIN + 10) * 60000) {
    log(`skipped: the previous tick (pid ${pid}) is still running`);
    process.exit(0);
  }
  log(`removing a stale lock (pid ${pid}, ${at})`);
}
writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
const unlock = () => rmSync(LOCK, { force: true });
process.on("exit", unlock);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));

try {
  // Deliveries (P8-T26): render and upload approved posts; no Claude needed.
  await runDeliveries({ dryRun: DRY, log }).catch((e) => log(`deliveries failed: ${e.message}`));

  // 2. Count (no Claude). answer_stage is the job runner's, render_deliver this script's.
  const open = await api(
    "/rest/v1/agent_requests?status=in.(open,working)&kind=not.in.(answer_stage,render_deliver)&select=id,status,lease_until",
  );
  const waiting = open.filter(
    (r) => r.status === "open" || new Date(r.lease_until) < new Date(),
  ).length;

  // Another computer's session still running? (started, not ended, within the longest session time)
  const since = new Date(Date.now() - (MAX_MIN + 10) * 60000).toISOString();
  const busy = await api(
    `/rest/v1/agent_checks?session_started=eq.true&session_ended_at=is.null&host=neq.${encodeURIComponent(HOST)}&checked_at=gte.${since}&select=host,checked_at&limit=1`,
  );

  const claude = waiting && !busy.length ? findClaude() : null;
  const start = Boolean(waiting && !busy.length && claude && !DRY);
  const note = !waiting
    ? "nothing to do"
    : busy.length
      ? `waiting: a session is running on ${busy[0].host}`
      : !claude
        ? "Claude Code not found (set CLAUDE_BIN)"
        : DRY
          ? "dry run: would start a session"
          : "session started";
  // 3. Record the check.
  const checkId = await rpc("agent_record_check", {
    p_host: HOST,
    p_open: waiting,
    p_started: start,
    p_note: note,
  });
  log(`${waiting} open request(s): ${note}${DRY && claude ? ` (${claude})` : ""}`);
  // Emails (P8-T22): queue what is due and send it; a mail problem never stops the tick.
  await sendEmails({ dryRun: DRY, log }).catch((e) => log(`emails failed: ${e.message}`));
  // Backup (P8-T27): content/clients/ to R2 between 01:00 and 06:00, only what changed.
  await runBackups({ scheduled: true, dryRun: DRY, log }).catch((e) =>
    log(`backup failed: ${e.message}`),
  );
  if (!start) process.exit(0);

  // 4. The session.
  const sessionLog = join(LOGS, `session-${new Date().toISOString().replace(/[:.]/g, "-")}.log`);
  const args = [
    "-p",
    "/process-queue",
    "--allowedTools",
    ALLOWED_TOOLS.join(","),
    "--permission-mode",
    "acceptEdits",
    "--output-format",
    "text",
  ];
  log(`starting ${claude} (log ${sessionLog.slice(REPO.length + 1)})`);
  // Its own process group (macOS/Linux), so the time limit stops Claude and everything it started.
  const child = spawn(claude, args, {
    cwd: REPO,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  child.stdout.on("data", (d) => appendFileSync(sessionLog, d));
  child.stderr.on("data", (d) => appendFileSync(sessionLog, d));
  const timer = setTimeout(() => {
    log(`session passed ${MAX_MIN} minutes: stopping it`);
    try {
      if (process.platform === "win32")
        spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
      else process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill();
    }
  }, MAX_MIN * 60000);
  const code = await new Promise((ok) => child.on("close", (c) => ok(c ?? -1)));
  clearTimeout(timer);

  // 5. Record the end.
  await rpc("agent_end_session", {
    p_id: checkId,
    p_exit_code: code,
    p_note: code === 0 ? "session finished" : `session ended with code ${code}`,
  });
  log(`session ended with code ${code}`);
  process.exit(code === 0 ? 0 : 1);
} catch (e) {
  log(`tick failed: ${e.message}`);
  process.exit(1);
}
