/** Environment configuration for Edge Functions. Values are server-side secrets. */
export interface Config {
  dbUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  n8nBaseUrl: string | null;
  n8nWebhookSecret: string | null;
  telegramWebhookSecret: string | null;
  crmUrl: string;
  allowedOrigins: string[];
  /** claude-code: answered by Claude Code on the owner's PC (relay.ts); anthropic: the API key. */
  aiProvider: "anthropic" | "claude-code" | "fake";
  anthropicApiKey: string | null;
  previewOrigin: string | null;
  previewSigningSecret: string | null;
  /** P8-T04: R2 bucket for company files; null until all four R2_* secrets are set. */
  r2: { endpoint: string; accessKeyId: string; secretAccessKey: string; bucket: string } | null;
}

function required(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`missing environment variable ${name}`);
  return v;
}

export function loadConfig(): Config {
  return {
    dbUrl: required("SUPABASE_DB_URL"),
    supabaseUrl: required("SUPABASE_URL"),
    supabaseAnonKey: required("SUPABASE_ANON_KEY"),
    supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
    n8nBaseUrl: Deno.env.get("N8N_BASE_URL") ?? null,
    n8nWebhookSecret: Deno.env.get("N8N_WEBHOOK_SECRET") ?? null,
    telegramWebhookSecret: Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? null,
    crmUrl: Deno.env.get("CRM_URL") ?? "http://localhost:5173",
    allowedOrigins: (
      Deno.env.get("CRM_ALLOWED_ORIGINS") ??
        Deno.env.get("CRM_URL") ??
        "http://localhost:5173"
    )
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    aiProvider: (["fake", "claude-code"] as const).find((p) => p === Deno.env.get("AI_PROVIDER")) ??
      "anthropic",
    anthropicApiKey: Deno.env.get("ANTHROPIC_API_KEY") ?? null,
    previewOrigin: Deno.env.get("PREVIEW_ORIGIN") ?? null,
    previewSigningSecret: Deno.env.get("PREVIEW_SIGNING_SECRET") ?? null,
    r2: r2Config(),
  };
}

function r2Config(): Config["r2"] {
  const endpoint = Deno.env.get("R2_ENDPOINT");
  const accessKeyId = Deno.env.get("R2_ACCESS_KEY_ID");
  const secretAccessKey = Deno.env.get("R2_SECRET_ACCESS_KEY");
  const bucket = Deno.env.get("R2_BUCKET");
  return endpoint && accessKeyId && secretAccessKey && bucket
    ? { endpoint, accessKeyId, secretAccessKey, bucket }
    : null;
}
