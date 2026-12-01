import type { AuthVerifier } from "./auth.ts";
import type { Sql } from "./db.ts";
import type { Dispatcher } from "./n8n.ts";
import type { R2Port } from "./r2.ts";
import type { StageAi } from "./stage-ai.ts";
import type { StoragePort } from "./storage.ts";
import type { UserAdminPort } from "./users.ts";

/** Everything a handler needs; tests inject fakes for auth, dispatch, storage, and network. */
export interface Deps {
  sql: Sql;
  auth: AuthVerifier;
  dispatcher: Dispatcher;
  storage: StoragePort;
  /** Creates client accounts (P5-T26); absent in tests that don't need it. */
  users?: UserAdminPort;
  /** Company files on Cloudflare R2 (P8-T04); absent until the R2_* secrets are set. */
  r2?: R2Port;
  config: {
    crmUrl: string;
    allowedOrigins: string[];
    n8nWebhookSecret: string | null;
    telegramWebhookSecret: string | null;
    previewOrigin?: string | null;
    previewSigningSecret?: string | null;
  };
  /** AI stages (Claude, or the fake provider in dev/CI). */
  ai?: StageAi;
  /** Runs work after the response is sent (EdgeRuntime.waitUntil in Supabase). */
  background?: (work: Promise<unknown>) => void;
  /** Network access for URL extraction (injectable for tests). */
  net?: {
    fetch: typeof fetch;
    resolve: (host: string) => Promise<string[]>;
  };
}
