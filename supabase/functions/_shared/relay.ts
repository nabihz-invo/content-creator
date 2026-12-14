/**
 * Claude Code relay (ADR-0011): AI stages answered by Claude Code on the owner's PC, with their
 * Claude subscription, instead of the Anthropic API.
 *
 * The transport doesn't call a model. It looks for the stored reply to this exact request
 * (job + attempt + params); without one it files an `answer_stage` request in the agent queue
 * (`agent_requests`, P8-T23) and throws `AiDeferred`, and the executor parks the job (`defer_job`).
 * The job runner answers the request with Claude Code and wakes the job (`agent_done`); the stage
 * then runs again from the start and this time the transport returns the stored reply, so prompts,
 * schema checks, retries and saving are unchanged.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type Anthropic from "@anthropic-ai/sdk";
import type { Sql } from "./db.ts";
import { LlmError, type Transport } from "./llm.ts";
import { canonicalJson, sha256Hex } from "./vendor/src/hash.ts";

/** The job a stage is running for (set by the executor around each stage). */
export const jobContext = new AsyncLocalStorage<{
  jobId: string;
  attempts: number;
  stage: string;
}>();

/** The request is waiting for Claude Code; not an error. */
export class AiDeferred extends Error {
  /** Checked by generateJson (llm.ts) so the signal passes through untouched. */
  readonly deferred = true;
  constructor(readonly requestId: string | null) {
    super("waiting for Claude Code");
  }
}

export function relayTransport(sql: Sql): Transport {
  return async (params) => {
    const ctx = jobContext.getStore();
    if (!ctx) throw new LlmError("the Claude Code relay runs only inside a job", "unknown", false);
    const key = await sha256Hex(canonicalJson({ job: ctx.jobId, attempt: ctx.attempts, params }));
    const [row] = await sql<
      {
        id: string;
        status: string;
        result: Anthropic.Beta.BetaMessage | null;
        error: string | null;
      }[]
    >`select r.id, r.status, r.result, r.error
      from public.agent_requests r
      join public.workflow_jobs j on j.id = ${ctx.jobId}
      join public.content_projects p on p.id = j.project_id
      where r.workspace_id = p.workspace_id and r.key = ${key}`;
    if (row?.status === "done" && row.result) return row.result;
    if (row?.status === "failed" || row?.status === "cancelled")
      throw new LlmError(
        `Claude Code could not answer: ${row.error ?? "unknown error"}`,
        "unknown",
        true,
      );
    if (row) throw new AiDeferred(row.id); // still being answered
    const [created] = await sql<{ id: string }[]>`
      insert into public.agent_requests (workspace_id, project_id, job_id, kind, payload, key)
      select p.workspace_id, j.project_id, j.id, 'answer_stage',
        ${sql.json({ stage: ctx.stage, params } as never)}, ${key}
      from public.workflow_jobs j join public.content_projects p on p.id = j.project_id
      where j.id = ${ctx.jobId}
      on conflict (workspace_id, key) do nothing
      returning id`;
    throw new AiDeferred(created?.id ?? null);
  };
}
