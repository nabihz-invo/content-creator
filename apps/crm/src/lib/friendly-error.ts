import { type Locale, translate } from "@/lib/i18n";

/** Error codes the database and api put in front of a message ("limit_reached: 2 ideas left"). */
const CODES = [
  "limit_reached",
  "plan_required",
  "payment_pending",
  "forbidden",
  "conflict",
  "validation_failed",
  "not_found",
] as const;
type Code = (typeof CODES)[number];

/** The code of a database/api error, from its hint, its code or its "code: detail" message. */
export function errorCode(e: unknown): Code | null {
  if (!e || typeof e !== "object") return null;
  const o = e as { hint?: unknown; code?: unknown; message?: unknown };
  for (const v of [o.hint, o.code]) if (typeof v === "string" && (CODES as readonly string[]).includes(v)) return v as Code;
  const m = typeof o.message === "string" ? /^([a-z_]+):/.exec(o.message) : null;
  return m && (CODES as readonly string[]).includes(m[1]!) ? (m[1] as Code) : null;
}

/**
 * A message a customer can read (P8-T21): the plan limit, a payment, the plan ending or no access,
 * in their language. In English the database's detail ("2 ideas left this month") follows.
 */
export function friendlyError(e: unknown, locale: Locale): string {
  const message = e instanceof Error || (e && typeof e === "object" && "message" in e)
    ? String((e as { message: unknown }).message ?? "")
    : String(e ?? "");
  const code = errorCode(e);
  if (!code) return message;
  const head = translate(locale, `errors.${code}`);
  const detail = message.replace(/^[a-z_]+:\s*/, "").trim();
  return locale === "en" && detail && detail !== message.trim() ? `${head} (${detail})` : head;
}
