/**
 * Platform admin routes (P8-T14). Sign-up is off (D13): the owner creates each company's logins here.
 * Everything else in the admin app goes through the admin_* RPCs, which check the caller themselves.
 */
import type { Context, Hono } from "hono";
import { requireUser } from "../_shared/auth.ts";
import type { Deps } from "../_shared/deps.ts";
import { ApiError } from "../_shared/errors.ts";
import { enforceRateLimit } from "../_shared/ratelimit.ts";
import { validate } from "../_shared/validate.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function body(c: Context): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw new ApiError("validation_failed", "body must be valid JSON");
  }
}

export function registerAdminRoutes(app: Hono, deps: Deps) {
  const { sql } = deps;

  // POST /api/admin/companies/:id/users — add a login to a company (the account is created if needed)
  app.post("/admin/companies/:id/users", async (c) => {
    const userId = await requireUser(c.req.raw, deps.auth);
    const [{ ok }] = await sql<
      { ok: boolean }[]
    >`select private.is_platform_admin(${userId}::uuid) as ok`;
    if (!ok) throw new ApiError("forbidden", "platform admins only");
    const companyId = c.req.param("id") ?? "";
    if (!UUID.test(companyId)) throw new ApiError("not_found", "company not found");
    await enforceRateLimit(sql, `user:${userId}:admin-add-user`, 60);
    const input = validate<{ email: string; role: string; display_name?: string }>(
      "addMember",
      await body(c),
    );
    const email = input.email.trim().toLowerCase();

    const [company] = await sql<
      { id: string }[]
    >`select id from public.workspaces where id = ${companyId}`;
    if (!company) throw new ApiError("not_found", "company not found");

    const [found] = await sql<{ id: string }[]>`
      select id from auth.users where lower(email) = ${email} limit 1`;
    let memberId = found?.id;
    let created = false;
    if (!memberId) {
      if (!deps.users) throw new ApiError("internal", "account creation is not configured");
      memberId = await deps.users.createMember(email, input.display_name?.trim());
      created = true;
    }
    // Checks the caller again, the seat limit (P8-T11) and the role; the audit log records the caller.
    await sql`select public.admin_add_member_as(${userId}::uuid, ${companyId}::uuid, ${memberId}::uuid,
      ${input.role}::public.member_role)`;
    return c.json({ user_id: memberId, created }, 201);
  });
}
