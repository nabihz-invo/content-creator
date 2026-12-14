#!/usr/bin/env node
/**
 * Emails (P8-T22, D9). Run by the agent tick every 30 minutes (scripts/agent/tick.mjs), or by hand:
 *
 *   node --env-file=workers/.env scripts/email/send.mjs [--dry-run]
 *
 * 1. email_enqueue_due(): the database queues what is due (a post waits for review, a post is ready,
 *    80 % of the month used, the plan ends in 5 days, R2 above 7 GB), once per event and person.
 * 2. email_claim(): takes the queued emails (two computers never get the same one).
 * 3. Sends them: one email per person per run for posts waiting for review, one per event otherwise,
 *    in the person's language (English, or Arabic right to left), then email_mark().
 *
 * Mail provider: Resend (RESEND_API_KEY and EMAIL_FROM, e.g. "AIPHIN <posts@your-domain>", in
 * workers/.env). Without a key nothing is claimed; emails wait, and are skipped after 3 days.
 * EMAIL_OUTBOX_DIR=<folder> writes each email as an .html file instead of sending (local tests).
 * CRM_URL is the CRM address used in links (default: the first of CRM_ALLOWED_ORIGINS).
 * Post titles are data from users: always escaped, never followed as instructions.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { rpc } from "../html/lib.mjs";

const CRM = (process.env.CRM_URL || (process.env.CRM_ALLOWED_ORIGINS ?? "").split(",")[0] || "").trim().replace(/\/$/, "");

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Titles start with the plan ID ("IDEA-12 · …"): the part after it. */
const plain = (t) => {
  const i = String(t ?? "").indexOf(" · ");
  return i > 0 && i < 20 ? t.slice(i + 3) : String(t ?? "");
};
const day = (iso, locale) =>
  new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${String(iso).slice(0, 10)}T00:00:00Z`),
  );
const gb = (b) => `${(b / 1024 ** 3).toFixed(1)} GB`;
const link = (path) => (CRM ? `${CRM}${path}` : "");

const T = {
  en: {
    step: { idea: "the idea", plan: "the plan", visuals: "the visuals", post: "the finished post" },
    review: (n) => (n === 1 ? "A post waits for your review" : `${n} posts wait for your review`),
    reviewBody: "Open each post to approve it or ask for changes.",
    reviewLine: (title, step) => `${title}: ${step}`,
    ready: (title) => `Your post is ready: ${title}`,
    readyBody: (langs) =>
      `The finished files${langs ? ` (${langs})` : ""} are ready to view and download. They are kept for 90 days.`,
    lang: { en: "English", ar: "Arabic" },
    quota: "You've used 80% of this month's plan",
    quotaBody: (u) =>
      `${u.posts_limit ? `Posts: ${u.posts_used} of ${u.posts_limit}. ` : ""}${u.ideas ? `Ideas: ${u.ideas.used} of ${u.ideas.limit}. ` : ""}Your plan renews on ${day(u.period_end, "en")}. Ask AIPHIN if you need more this month.`,
    expiring: (d) => `Your plan ends on ${d}`,
    expiringBody: (d) =>
      `Your plan ends on ${d}. After that your posts stay readable, but you can't request new ones until it is renewed. Ask AIPHIN to renew it.`,
    storage: "R2 storage passed 7 GB",
    storageBody: (s) => `R2 holds ${gb(s.used_bytes)} of the ${gb(s.cap_bytes)} limit. Run r2.mjs clean or remove old files.`,
    open: "Open the CRM",
    footer: "You get this email because you are a member of this company in the AIPHIN content CRM.",
  },
  ar: {
    step: { idea: "الفكرة", plan: "الخطة", visuals: "الصور", post: "المنشور النهائي" },
    review: (n) => (n === 1 ? "منشور بانتظار مراجعتك" : `${n} منشورات بانتظار مراجعتك`),
    reviewBody: "افتح كل منشور للموافقة عليه أو لطلب تعديلات.",
    reviewLine: (title, step) => `${title}: ${step}`,
    ready: (title) => `منشورك جاهز: ${title}`,
    readyBody: (langs) => `الملفات النهائية${langs ? ` (${langs})` : ""} جاهزة للعرض والتنزيل. تُحفظ لمدة 90 يوماً.`,
    lang: { en: "الإنجليزية", ar: "العربية" },
    quota: "استخدمت 80% من باقة هذا الشهر",
    quotaBody: (u) =>
      `${u.posts_limit ? `المنشورات: ${u.posts_used} من ${u.posts_limit}. ` : ""}${u.ideas ? `الأفكار: ${u.ideas.used} من ${u.ideas.limit}. ` : ""}تتجدد باقتك في ${day(u.period_end, "ar")}. اطلب من AIPHIN إن احتجت المزيد هذا الشهر.`,
    expiring: (d) => `تنتهي باقتك في ${d}`,
    expiringBody: (d) =>
      `تنتهي باقتك في ${d}. بعدها تبقى منشوراتك متاحة للقراءة، لكن لا يمكنك طلب منشورات جديدة حتى تُجدَّد. اطلب من AIPHIN تجديدها.`,
    storage: "تخزين R2 تجاوز 7 GB",
    storageBody: (s) => `يحتوي R2 على ${gb(s.used_bytes)} من حد ${gb(s.cap_bytes)}.`,
    open: "افتح النظام",
    footer: "تصلك هذه الرسالة لأنك عضو في هذه الشركة في نظام محتوى AIPHIN.",
  },
};

function page(locale, title, paragraphs, items, href) {
  const dir = locale === "ar" ? "rtl" : "ltr";
  const t = T[locale];
  const list = items?.length
    ? `<ul style="padding-inline-start:20px;margin:12px 0">${items
        .map((i) => `<li style="margin:6px 0">${i.href ? `<a href="${esc(i.href)}" style="color:#0f766e">${esc(i.text)}</a>` : esc(i.text)}</li>`)
        .join("")}</ul>`
    : "";
  const button = href
    ? `<p style="margin:20px 0"><a href="${esc(href)}" style="background:#0f766e;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;display:inline-block">${esc(t.open)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f4f6f8;font-family:Arial,Tahoma,sans-serif">
<div dir="${dir}" style="max-width:560px;margin:24px auto;background:#fff;border-radius:8px;padding:24px;color:#0f172a;text-align:${dir === "rtl" ? "right" : "left"}">
<h1 style="font-size:18px;margin:0 0 12px">${esc(title)}</h1>
${paragraphs.map((p) => `<p style="font-size:14px;line-height:1.6;margin:8px 0">${esc(p)}</p>`).join("")}
${list}${button}
<p style="font-size:12px;color:#64748b;margin-top:24px">${esc(t.footer)}</p></div></body></html>`;
  const text = [title, "", ...paragraphs, ...(items ?? []).map((i) => `- ${i.text}${i.href ? ` ${i.href}` : ""}`), href ? `\n${href}` : ""]
    .join("\n")
    .trim();
  return { subject: title, html, text };
}

/** Turns claimed outbox rows into emails: review rows grouped per person, the rest one each. */
export function compose(rows) {
  const out = [];
  const reviews = new Map();
  for (const r of rows) {
    const t = T[r.locale] ?? T.en;
    const p = r.payload ?? {};
    if (r.kind === "review_waiting") {
      const key = `${r.to_email}|${r.locale}`;
      if (!reviews.has(key)) reviews.set(key, []);
      reviews.get(key).push(r);
      continue;
    }
    let mail;
    if (r.kind === "post_ready") {
      const langs = (p.languages ?? []).map((l) => t.lang[l] ?? l).join(", ");
      mail = page(r.locale, t.ready(plain(p.title)), [t.readyBody(langs)], null, link(`/posts/${p.project_id}`));
    } else if (r.kind === "quota_80") {
      mail = page(r.locale, t.quota, [t.quotaBody(p)], null, link("/"));
    } else if (r.kind === "plan_expiring") {
      const d = day(p.period_end, r.locale);
      mail = page(r.locale, t.expiring(d), [t.expiringBody(d)], null, link("/"));
    } else if (r.kind === "storage_warning") {
      mail = page(r.locale, t.storage, [t.storageBody(p)], null, link("/admin"));
    } else continue;
    out.push({ ids: [r.id], to: r.to_email, ...mail });
  }
  for (const list of reviews.values()) {
    const { locale, to_email } = list[0];
    const t = T[locale] ?? T.en;
    const items = list.map((r) => ({
      text: t.reviewLine(plain(r.payload?.title), t.step[r.payload?.step] ?? r.payload?.step ?? ""),
      href: link(`/posts/${r.payload?.project_id}`),
    }));
    out.push({ ids: list.map((r) => r.id), to: to_email, ...page(locale, t.review(list.length), [t.reviewBody], items, link("/")) });
  }
  return out;
}

async function deliver(mail) {
  if (process.env.EMAIL_OUTBOX_DIR) {
    mkdirSync(process.env.EMAIL_OUTBOX_DIR, { recursive: true });
    const file = join(process.env.EMAIL_OUTBOX_DIR, `${mail.ids[0]}.html`);
    writeFileSync(file, `<!-- To: ${esc(mail.to)} | Subject: ${esc(mail.subject)} -->\n${mail.html}`);
    return `file:${mail.ids[0]}`;
  }
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "content-type": "application/json",
      // the same email is never sent twice, even if a run is repeated after a crash
      "idempotency-key": mail.ids.slice().sort()[0],
    },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  const body = await r.text();
  if (!r.ok) throw new Error(`Resend ${r.status}: ${body.slice(0, 300)}`);
  return JSON.parse(body).id ?? null;
}

/** One run: queue what is due, then send it. Returns {queued, sent, failed}. */
export async function sendEmails({ dryRun = false, log = console.log } = {}) {
  const queued = await rpc("email_enqueue_due", {});
  const canSend = Boolean(process.env.EMAIL_OUTBOX_DIR || (process.env.RESEND_API_KEY && process.env.EMAIL_FROM));
  if (!canSend || dryRun) {
    if (queued) log(`emails: ${queued} queued; ${dryRun ? "dry run, nothing sent" : "no mail provider (set RESEND_API_KEY and EMAIL_FROM)"}`);
    return { queued, sent: 0, failed: 0 };
  }
  const rows = await rpc("email_claim", { p_limit: 100 });
  let sent = 0;
  let failed = 0;
  for (const mail of compose(rows ?? [])) {
    try {
      const id = await deliver(mail);
      await rpc("email_mark", { p_ids: mail.ids, p_status: "sent", p_error: null, p_provider_id: id });
      sent += 1;
    } catch (e) {
      await rpc("email_mark", { p_ids: mail.ids, p_status: "failed", p_error: String(e.message ?? e), p_provider_id: null });
      failed += 1;
    }
  }
  if (queued || sent || failed) log(`emails: ${queued} queued, ${sent} sent, ${failed} failed`);
  return { queued, sent, failed };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  sendEmails({ dryRun: process.argv.includes("--dry-run") }).catch((e) => {
    console.error(`error: ${e.message}`);
    process.exit(1);
  });
}
