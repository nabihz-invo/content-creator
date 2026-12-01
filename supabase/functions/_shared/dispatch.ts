/**
 * Job hand-over and the signed calls of the job runner (ADR-0010, ADR-0014).
 * n8n is retired: a queued job stays in workflow_jobs and the job runner on the owner's PC picks
 * it up and calls /internal/run-job, signed with N8N_WEBHOOK_SECRET (name kept from n8n days; the
 * job kind 'n8n' likewise means "run by the api function"). Notifications are not sent anywhere.
 *
 * Calling convention: body = JSON, headers x-cc-timestamp (unix seconds) and
 * x-cc-signature = "sha256=" + hex HMAC-SHA256(secret, `${timestamp}.${body}`), within 5 minutes.
 */

export interface JobRef {
  job_id: string;
  project_id: string | null;
  stage: string;
  /** For the notify workflow: configuration_ready, clarification_needed, script_ready, creative_ready, media_ready, needs_attention. */
  event?: string;
}

export interface Dispatcher {
  dispatch(workflow: string, job: JobRef): Promise<boolean>;
}

const encoder = new TextEncoder();

export async function signBody(secret: string, timestamp: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time verification of an incoming signed request (used by internal endpoints). */
export async function verifySignature(
  secret: string,
  timestampHeader: string | null,
  signatureHeader: string | null,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!timestampHeader || !signatureHeader?.startsWith("sha256=")) return false;
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 300) return false;
  const expected = await signBody(secret, ts, body);
  const given = signatureHeader.slice("sha256=".length);
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** Leaves jobs queued for the job runner (nothing to push to). */
export function queueDispatcher(): Dispatcher {
  return {
    dispatch() {
      return Promise.resolve(false);
    },
  };
}

/** Pipeline stage → workflow slug (kept in job references and the monitor). */
export const STAGE_WORKFLOW: Record<string, string> = {
  analysis: "analyze",
  questionnaire: "analyze",
  brief: "answers",
  script: "script",
  creative: "creative",
  render: "render",
  publish: "publish",
  notify: "notify",
};
