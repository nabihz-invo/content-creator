// node --test scripts/email/send.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";

process.env.SUPABASE_URL ??= "http://127.0.0.1:1";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test";
process.env.CRM_URL = "https://crm.example";
const { compose } = await import("./send.mjs");

const row = (id, kind, payload, to = "a@example.com", locale = "en") => ({ id, kind, payload, to_email: to, locale });

test("review emails are grouped per person, other kinds go one by one", () => {
  const mails = compose([
    row("1", "review_waiting", { project_id: "p1", title: "IDEA-1 · Scan day", step: "idea" }),
    row("2", "review_waiting", { project_id: "p2", title: "Eid <b>offer</b>", step: "post" }),
    row("3", "review_waiting", { project_id: "p3", title: "Other", step: "plan" }, "b@example.com", "ar"),
    row("4", "post_ready", { project_id: "p1", title: "Scan day", languages: ["en", "ar"] }),
  ]);
  assert.equal(mails.length, 3);
  const a = mails.find((m) => m.to === "a@example.com" && m.ids.length === 2);
  assert.equal(a.subject, "2 posts wait for your review");
  assert.match(a.html, /Scan day: the idea/);
  assert.doesNotMatch(a.html, /IDEA-1/, "the plan ID prefix is dropped");
  assert.match(a.html, /Eid &lt;b&gt;offer&lt;\/b&gt;/, "titles are escaped");
  assert.match(a.html, /https:\/\/crm\.example\/posts\/p2/);
  const b = mails.find((m) => m.to === "b@example.com");
  assert.match(b.html, /dir="rtl"/);
  assert.equal(b.subject, "منشور بانتظار مراجعتك");
  const ready = mails.find((m) => m.ids[0] === "4");
  assert.equal(ready.subject, "Your post is ready: Scan day");
  assert.match(ready.text, /English, Arabic/);
});

test("plan ending and quota emails carry the date", () => {
  const [m] = compose([row("5", "plan_expiring", { period_end: "2027-01-14" })]);
  assert.equal(m.subject, "Your plan ends on January 14, 2027");
  const [q] = compose([row("6", "quota_80", { posts_used: 8, posts_limit: 10, ideas: { used: 9, limit: 10 }, period_end: "2027-01-14" })]);
  assert.match(q.text, /Posts: 8 of 10\. Ideas: 9 of 10\./);
});
