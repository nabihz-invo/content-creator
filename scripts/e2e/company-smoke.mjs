// P8-T29: end-to-end smoke for the platform admin and a company user, against the local stack.
//
//   node scripts/e2e/company-smoke.mjs [base url, default http://127.0.0.1:4173]
//
// Admin (browser): new plan → new company → active → brand → assign the plan (waits for payment) → record the
// payment → add the company's admin login. Company admin (browser): the company app with its usage
// card, no admin screens (the route and the admin RPCs refuse), add two ideas, the third is refused by
// the plan's idea cap with the friendly message, calendar and library pages open, the glass layout
// (rail + dock) and the month plan as cards with type and status filters (P8-T36/T37). An internal team
// member sees "platform admin only" on /admin. Fails on any console error not expected by a step.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ANON_KEY, SERVICE_ROLE_KEY } from "../local-stack/keys.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const SHOTS = join(ROOT, "docs/screenshots");
mkdirSync(SHOTS, { recursive: true });
const BASE = process.argv[2] ?? "http://127.0.0.1:4173";
const SUPA = process.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321";
const run = Date.now().toString(36);
const svc = {
  apikey: SERVICE_ROLE_KEY,
  authorization: `Bearer ${SERVICE_ROLE_KEY}`,
  "content-type": "application/json",
};

let failed = 0;
function check(ok, what) {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failed++;
}
async function json(res) {
  const body = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${body.slice(0, 300)}`);
  return body ? JSON.parse(body) : null;
}
async function createUser(email, password) {
  return json(
    await fetch(`${SUPA}/auth/v1/admin/users`, {
      method: "POST",
      headers: svc,
      body: JSON.stringify({ email, password, email_confirm: true }),
    }),
  );
}
async function signIn(email, password) {
  return json(
    await fetch(`${SUPA}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: ANON_KEY, "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),
  );
}

const browser = await chromium.launch();
const errors = [];
let expectErrors = false;
async function pageFor(session) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: "en-US" });
  await ctx.addInitScript((s) => {
    if (window !== window.top) return;
    localStorage.setItem("sb-127-auth-token", JSON.stringify(s));
    localStorage.setItem("cc.theme", "light");
    localStorage.setItem("cc.locale", "en");
  }, session);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on(
    "console",
    (m) => m.type() === "error" && !expectErrors && errors.push(`console: ${m.text()}`),
  );
  return page;
}
const toast = (page, text) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text }).first().waitFor({ timeout: 15000 });

try {
  // ---------------------------------------------------------------- platform admin
  const password = `pw-${run}-Secret!`;
  const adminEmail = `admin-${run}@example.com`;
  const admin = await createUser(adminEmail, password);
  await json(
    await fetch(`${SUPA}/rest/v1/platform_admins`, {
      method: "POST",
      headers: svc,
      body: JSON.stringify({ user_id: admin.id }),
    }),
  );
  const ap = await pageFor(await signIn(adminEmail, password));

  console.log("admin: plan");
  await ap.goto(`${BASE}/admin/plans`);
  await ap.getByRole("button", { name: "New plan" }).click();
  await ap.locator("#pd-name").fill(`Smoke ${run}`);
  await ap.locator("#pd-code").fill(`smoke-${run}`);
  await ap.locator("#pd-price").fill("100");
  await ap.locator("#pd-q-image").fill("2");
  await ap.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await ap.getByText(`Smoke ${run}`).first().waitFor();
  check(true, "admin created a plan");

  console.log("admin: company");
  await ap.goto(`${BASE}/admin`);
  await ap.getByRole("button", { name: "New company" }).first().click();
  await ap.locator("#nc-name").fill(`Smoke Co ${run}`);
  await ap.locator("#nc-contact_email").fill(`billing-${run}@example.com`);
  await ap.getByRole("dialog").getByRole("button", { name: "Create" }).click();
  await ap.waitForURL(/\/admin\/companies\//);
  const companyId = ap.url().split("/").pop();
  check(Boolean(companyId), "admin created a company and opened its page");

  await ap.locator("#cp-status").selectOption("active");
  await ap.waitForResponse((r) => r.url().includes("admin_set_company_status") && r.ok());

  await ap.locator("#br-name").fill("Smoke Brand");
  await ap.getByRole("button", { name: "Add brand" }).click();
  await toast(ap, "Smoke Brand");

  await ap
    .locator("#pl-plan")
    .selectOption({ label: `Smoke ${run} · $100.00` })
    .catch(async () => {
      const value = await ap
        .locator("#pl-plan option", { hasText: `Smoke ${run}` })
        .getAttribute("value");
      await ap.locator("#pl-plan").selectOption(value);
    });
  await ap.getByRole("button", { name: "Assign", exact: true }).click();
  await toast(ap, "Plan assigned");

  await ap.locator("#py-amount").fill("100");
  await ap.getByRole("button", { name: "Record payment" }).click();
  await toast(ap, "Payment recorded");
  check(true, "plan assigned and payment recorded");

  const userEmail = `owner-${run}@example.com`;
  await ap.locator("#us-email").fill(userEmail);
  await ap.locator("#us-role").selectOption("admin");
  await ap.getByRole("button", { name: "Add user" }).click();
  await toast(ap, userEmail);
  check(true, "admin added the company's admin login");
  await ap.screenshot({ path: join(SHOTS, "p8-admin-company.png"), fullPage: true });

  // ---------------------------------------------------------------- company admin
  const [{ id: userId }] = await json(
    await fetch(`${SUPA}/rest/v1/rpc/admin_company_members`, {
      method: "POST",
      headers: svc,
      body: JSON.stringify({ p_company_id: companyId }),
    }),
  ).then((rows) =>
    rows.filter((r) => r.email === userEmail).map((r) => ({ id: r.user_id ?? r.id })),
  );
  await json(
    await fetch(`${SUPA}/auth/v1/admin/users/${userId}`, {
      method: "PUT",
      headers: svc,
      body: JSON.stringify({ password }),
    }),
  );
  const session = await signIn(userEmail, password);
  const cp = await pageFor(session);

  console.log("company: app");
  await cp.goto(BASE);
  await cp.getByRole("heading", { name: "Your posts" }).waitFor();
  check(await cp.getByText(/Ideas used: 0 of 2/).isVisible(), "usage card shows the plan's ideas");

  await cp.goto(`${BASE}/admin`);
  await cp.getByRole("heading", { name: "Your posts" }).waitFor();
  check(!cp.url().includes("/admin"), "company user is sent away from /admin");
  const refused = await fetch(`${SUPA}/rest/v1/rpc/admin_companies`, {
    method: "POST",
    headers: {
      apikey: ANON_KEY,
      authorization: `Bearer ${session.access_token}`,
      "content-type": "application/json",
    },
    body: "{}",
  });
  check(!refused.ok, `admin RPC refused for a company user (${refused.status})`);

  console.log("company: ideas");
  for (const [i, title] of [
    "Weekend stock tips",
    "Count faster before Eid",
    "One idea too many",
  ].entries()) {
    await cp.goto(BASE);
    await cp.getByRole("button", { name: "Add an idea" }).click();
    const d = cp.getByRole("dialog");
    await d.getByLabel("Title").fill(title);
    await d
      .getByLabel("The idea")
      .fill(`${title}: a short post for shop owners about keeping stock right.`);
    if (i < 2) {
      await d.getByRole("button", { name: "Add the idea" }).click();
      await cp.waitForURL(/\/posts\//);
      await cp.getByText("Approve this idea to start the post").waitFor();
      check(true, `idea ${i + 1} added and opened at the Idea step`);
    } else {
      expectErrors = true; // the refused request logs a 400
      await d.getByRole("button", { name: "Add the idea" }).click();
      await toast(cp, "reached your plan's limit");
      expectErrors = false;
      check(true, "third idea refused by the plan's idea cap with the friendly message");
      await cp.screenshot({ path: join(SHOTS, "p8-company-quota.png"), fullPage: true });
    }
  }

  for (const [path, heading] of [
    ["/calendar", /calendar/i],
    ["/library", /library/i],
  ]) {
    await cp.goto(`${BASE}${path}`);
    await cp.getByRole("heading", { name: heading }).first().waitFor();
    check(true, `company page ${path} opens`);
  }

  // P8-T36/T37: glass layout (rail + section dock) and the month plan as filtered cards.
  console.log("company: month plan cards");
  check(await cp.locator("nav[aria-label='Quick navigation']").isVisible(), "glass rail shown");
  check(await cp.locator("nav[aria-label='Your pages']").isVisible(), "section dock shown");
  const [{ id: brandId }] = await json(
    await fetch(`${SUPA}/rest/v1/brands?workspace_id=eq.${companyId}&select=id`, { headers: svc }),
  );
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
  const [plan] = await json(
    await fetch(`${SUPA}/rest/v1/month_plans`, {
      method: "POST",
      headers: { ...svc, prefer: "return=representation" },
      body: JSON.stringify({
        workspace_id: companyId,
        brand_id: brandId,
        month,
        version: 1,
        summary: "Smoke plan",
      }),
    }),
  );
  const item = (position, format, status) => ({
    plan_id: plan.id,
    workspace_id: companyId,
    position,
    post_date: month.slice(0, 8) + String(position * 3).padStart(2, "0"),
    format,
    topic: `Smoke ${format} ${position}`,
    key_message: "A short message.",
    status,
  });
  await json(
    await fetch(`${SUPA}/rest/v1/month_plan_items`, {
      method: "POST",
      headers: svc,
      body: JSON.stringify([
        item(1, "reel", "pending"),
        item(2, "reel", "approved"),
        item(3, "carousel", "pending"),
        item(4, "image", "declined"),
      ]),
    }),
  );
  await cp.goto(`${BASE}/plan`);
  await cp.getByTestId("plan-item").first().waitFor();
  check((await cp.getByTestId("plan-item").count()) === 4, "month plan shows every post as a card");
  await cp.getByRole("group", { name: "Type" }).getByRole("button", { name: /Reel/ }).click();
  check((await cp.getByTestId("plan-item").count()) === 2, "type filter shows only reels");
  await cp
    .getByRole("group", { name: "Status" })
    .getByRole("button", { name: /To decide/ })
    .click();
  check((await cp.getByTestId("plan-item").count()) === 1, "type + status filters combine");
  check(await cp.getByText("1 of 4 posts").isVisible(), "filter counter");
  await cp.screenshot({ path: join(SHOTS, "p8-month-plan-cards.png"), fullPage: true });

  // ---------------------------------------------------------------- internal team member
  const teamEmail = `team-${run}@example.com`;
  await createUser(teamEmail, password);
  const tp = await pageFor(await signIn(teamEmail, password));
  await tp.goto(`${BASE}/admin`);
  await tp.getByText("This page is for the platform admin only.").waitFor();
  check(true, "internal team member sees the admin-only notice");
} catch (e) {
  check(false, `stopped: ${e.message}`);
}

check(
  errors.length === 0,
  `no console errors${errors.length ? `: ${errors.slice(0, 5).join(" | ")}` : ""}`,
);
await browser.close();
console.log(failed ? `${failed} check(s) failed` : "company smoke passed");
process.exit(failed ? 1 : 0);
