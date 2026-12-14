#!/usr/bin/env node
/**
 * Saves the ideas a session wrote for a `generate_ideas` request (P8-T24) as new ideas of that
 * request's company and brand, waiting for review (status `new`, no analysis started).
 *
 *   node --env-file=workers/.env scripts/agent/add-ideas.mjs <request-id> --file ideas.json [--dry-run]
 *
 * ideas.json: [{ "title": "…", "idea": "…", "format": "image|carousel|reel|story",
 *                "language": "en|ar" (optional), "notes": "…" (optional), "preferred_date": "YYYY-MM-DD" (optional) }]
 *
 * The request must be `working` (claimed). Each idea is created as the person who asked (or a
 * company admin when the team filed it), so the idea cap and brand rules apply (D5); a repeat run
 * makes no duplicates (one source key per request and position). Prints the new ideas; then finish
 * the request with `queue.mjs done <id> --result-json '{"ideas": [...]}'`.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { api, rpc } from "../html/lib.mjs";

const [id, ...rest] = process.argv.slice(2);
const opt = (k) => {
  const i = rest.indexOf(`--${k}`);
  return i < 0 ? undefined : rest[i + 1];
};
const DRY = rest.includes("--dry-run");
if (!/^[0-9a-f-]{36}$/.test(id ?? "") || !opt("file")) {
  console.error("usage: add-ideas.mjs <request-id> --file ideas.json [--dry-run]");
  process.exit(1);
}
const FORMATS = { image: "static", carousel: "carousel", reel: "video", story: "video" };

const [r] = await api(`/rest/v1/agent_requests?id=eq.${id}&select=*`);
if (!r) throw new Error("no such request");
if (r.kind !== "generate_ideas") throw new Error(`this is a ${r.kind} request, not generate_ideas`);
if (r.status !== "working") throw new Error(`the request is ${r.status}; claim it first`);

const ideas = JSON.parse(readFileSync(opt("file"), "utf8"));
if (!Array.isArray(ideas) || ideas.length === 0)
  throw new Error("ideas.json must be a non-empty array");
const want = Number(r.payload.count ?? ideas.length);
if (ideas.length > want)
  throw new Error(`the company asked for ${want} ideas; the file has ${ideas.length}`);
const problems = ideas.flatMap((x, i) => [
  ...(typeof x.title === "string" && x.title.trim().length >= 3 && x.title.length <= 120
    ? []
    : [`#${i + 1}: title (3–120 characters)`]),
  ...(typeof x.idea === "string" && x.idea.trim().length >= 10 && x.idea.length <= 4000
    ? []
    : [`#${i + 1}: idea (10–4000 characters)`]),
  ...(FORMATS[x.format] ? [] : [`#${i + 1}: format must be image, carousel, reel or story`]),
  ...(x.language == null || ["en", "ar"].includes(x.language)
    ? []
    : [`#${i + 1}: language is en or ar`]),
  ...(x.preferred_date == null || /^\d{4}-\d{2}-\d{2}$/.test(x.preferred_date)
    ? []
    : [`#${i + 1}: preferred_date is YYYY-MM-DD`]),
]);
if (problems.length) throw new Error(`ideas.json:\n  ${problems.join("\n  ")}`);

// The person who asked, or a company admin when the team filed it.
let actor = r.requested_by;
const members = await api(
  `/rest/v1/workspace_members?workspace_id=eq.${r.workspace_id}&select=user_id,role`,
);
if (!members.some((m) => m.user_id === actor && ["admin", "editor"].includes(m.role)))
  actor = members.find((m) => m.role === "admin")?.user_id;
if (!actor) throw new Error("the company has no admin to file the ideas as");

const made = [];
for (const [i, x] of ideas.entries()) {
  const record = {
    title: x.title.trim(),
    original_idea: x.idea.trim(),
    brand_id: r.brand_id,
    input_source: "manual",
    content_type: FORMATS[x.format],
    language: x.language ?? null,
    source_metadata: {
      origin: "agent_request",
      request_id: r.id,
      format: x.format,
      notes: x.notes ?? null,
      preferred_date: x.preferred_date ?? null,
    },
  };
  if (DRY) {
    console.log(`would add: [${x.format}] ${record.title}`);
    continue;
  }
  const res = await rpc("create_project", {
    p_workspace_id: r.workspace_id,
    p_actor_id: actor,
    p_record: record,
    p_dedupe_hash: createHash("sha256")
      .update(`${record.title}\n${record.original_idea}`)
      .digest("hex"),
    p_allow_duplicate: false,
    p_source_key: `agent:${r.id}:${i + 1}`,
    p_auto_analyze: false,
  });
  if (res.created)
    await api(`/rest/v1/content_projects?id=eq.${res.project_id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ post_format: x.format }),
    });
  made.push({
    project_id: res.project_id,
    title: record.title,
    format: x.format,
    created: res.created,
    duplicate_of: res.duplicate_of,
  });
  console.log(
    `${res.created ? "added" : res.replayed ? "already added" : "duplicate of an existing idea"}: [${x.format}] ${record.title}`,
  );
}
if (!DRY) console.log(JSON.stringify({ ideas: made }));
