#!/usr/bin/env node
/**
 * Saves a month plan (P8-T32) for a claimed `make_month_plan` request.
 *
 *   node --env-file=workers/.env scripts/agent/save-plan.mjs <request-id> --file <folder>/plan.json [--dry-run]
 *
 * plan.json:
 *   { "summary": "the month in two or three sentences",
 *     "items": [ { "post_date": "YYYY-MM-DD", "format": "image|carousel|reel|story",
 *                  "language": "en" | "ar" | null (both), "topic": "…", "key_message": "…", "notes": "…",
 *                  "assets": [ { "kind": "image|background|music|voice|other", "shows": "plain words",
 *                                "prompt": "…", "code": "library code when reused", "reuse": true|false } ],
 *                  "from_item": "<id of the same post in the version being revised>" } ] }
 *
 * The database saves it as the next version for the brand and month (the one under review is replaced);
 * a post approved before (from_item) keeps its idea. Then finish the request with
 * `queue.mjs done <id> --result-json '{"plan_id": "…"}'`.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertInsideCompany } from "../lib/company-scope.mjs";
import { api, rpc } from "../html/lib.mjs";

const argv = process.argv.slice(2);
const id = argv[0];
const fi = argv.indexOf("--file");
const file = fi > 0 ? resolve(argv[fi + 1]) : null;
const dry = argv.includes("--dry-run");
if (!/^[0-9a-f-]{36}$/.test(id ?? "") || !file) {
  console.error("usage: save-plan.mjs <request-id> --file plan.json [--dry-run]");
  process.exit(2);
}

const [r] = await api(`/rest/v1/agent_requests?id=eq.${id}&select=id,workspace_id,brand_id,kind,status,payload`);
if (!r || r.kind !== "make_month_plan") throw new Error("not a make_month_plan request");
if (r.status !== "working") throw new Error(`the request is ${r.status}; claim it first (queue.mjs claim)`);
const [company] = await api(`/rest/v1/workspaces?id=eq.${r.workspace_id}&select=slug`);
assertInsideCompany(company.slug, file);

const plan = JSON.parse(readFileSync(file, "utf8"));
const month = String(r.payload.month).slice(0, 7);
const FORMATS = ["image", "carousel", "reel", "story"];
const KINDS = ["image", "background", "music", "voice", "other"];
const errors = [];
if (!Array.isArray(plan.items) || plan.items.length < 1 || plan.items.length > 60)
  errors.push("items: 1 to 60 posts");
for (const [i, x] of (plan.items ?? []).entries()) {
  const n = `post ${i + 1}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(x.post_date ?? "") || !x.post_date.startsWith(month))
    errors.push(`${n}: post_date must be a day in ${month}`);
  if (!FORMATS.includes(x.format)) errors.push(`${n}: format is one of ${FORMATS.join(", ")}`);
  if (x.language != null && !["en", "ar"].includes(x.language)) errors.push(`${n}: language is en, ar or null`);
  if (!x.topic?.trim() || x.topic.length > 300) errors.push(`${n}: topic (1–300 characters)`);
  if (!x.key_message?.trim() || x.key_message.length > 1000) errors.push(`${n}: key_message (1–1000)`);
  for (const a of x.assets ?? [])
    if (!KINDS.includes(a.kind) || !a.shows?.trim()) errors.push(`${n}: each asset needs kind and shows`);
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
const byFormat = plan.items.reduce((m, x) => ((m[x.format] = (m[x.format] ?? 0) + 1), m), {});
console.error(`${plan.items.length} posts for ${month}: ${JSON.stringify(byFormat)}`);
if (dry) process.exit(0);
const planId = await rpc("month_plan_save", { p_request_id: r.id, p_plan: plan });
console.log(JSON.stringify({ request: r.id, plan_id: planId }, null, 2));
