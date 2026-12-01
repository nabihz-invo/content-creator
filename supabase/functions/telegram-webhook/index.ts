import { loadConfig } from "../_shared/config.ts";
import { connect } from "../_shared/db.ts";
import { queueDispatcher } from "../_shared/dispatch.ts";
import { supabaseStorage } from "../_shared/storage.ts";
import { createTelegramHandler } from "./handler.ts";

const config = loadConfig();
const handler = createTelegramHandler({
  sql: connect(config.dbUrl),
  // Telegram requests carry no user JWT; identity comes from the linked profile.
  auth: { verify: () => Promise.resolve(null) },
  dispatcher: queueDispatcher(),
  storage: supabaseStorage(config.supabaseUrl, config.supabaseServiceRoleKey),
  config,
});

const port = Deno.env.get("PORT");
if (port) Deno.serve({ port: Number(port) }, handler);
else Deno.serve(handler);
