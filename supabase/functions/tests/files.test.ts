import { assert, assertEquals } from "@std/assert";
import { createApp } from "../api/app.ts";
import type { R2Port } from "../_shared/r2.ts";
import { authed, createUser, makeDeps, sql } from "./helpers.ts";

const BASE = "http://localhost/api";

/** Fake R2: links are "signed:<key>" so the test can see which object a link points at. */
function fakeR2(): R2Port {
  return {
    signPut: (key) => Promise.resolve(`signed-put:${key}`),
    signGet: (key) => Promise.resolve(`signed:${key}`),
    head: () => Promise.resolve(null),
    remove: () => Promise.resolve(),
  };
}

/** A ready page file of the user's default brand, with an optional small copy (P8-T05). */
async function pageFile(workspaceId: string, withThumb: boolean) {
  const [brand] = await sql<{ id: string }[]>`
    insert into public.brands (workspace_id, name) values (${workspaceId}, 'Page files brand') returning id`;
  const sum = crypto.randomUUID().replaceAll("-", "").padEnd(64, "0");
  const [f] = await sql<{ id: string; r2_key: string }[]>`
    select id, r2_key from public.file_request_upload(null, ${workspaceId}::uuid, 'asset', 'bg.jpg',
      'image/jpeg', 300000, ${brand!.id}::uuid, null, null, null, ${sum})`;
  await sql`select public.file_mark_ready(null, ${f!.id}::uuid, 300000)`;
  let thumb: { id: string; r2_key: string } | undefined;
  if (withThumb) {
    [thumb] = await sql<{ id: string; r2_key: string }[]>`
      select id, r2_key from public.file_request_upload(null, ${workspaceId}::uuid, 'asset', 'bg.thumb.webp',
        'image/webp', 20000, ${brand!.id}::uuid, null, ${"thumb:" + f!.id}, null, null)`;
    await sql`select public.file_mark_ready(null, ${thumb!.id}::uuid, 20000)`;
  }
  return { file: f!, thumb };
}

Deno.test("POST /files/links signs the page files the caller may see", async () => {
  const deps = makeDeps();
  deps.r2 = fakeR2();
  const app = createApp(deps);
  const owner = await createUser("fl-owner");
  const other = await createUser("fl-other");
  const { file, thumb } = await pageFile(owner.workspaceId, true);
  const foreign = await pageFile(other.workspaceId, false);

  const res = await app.request(
    `${BASE}/files/links`,
    authed(owner.id, { method: "POST", json: { ids: [file.id, foreign.file.id] } }),
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(
    body.links,
    { [file.id]: `signed:${file.r2_key}` },
    "another company's file is left out",
  );

  const small = await app.request(
    `${BASE}/files/links`,
    authed(owner.id, { method: "POST", json: { ids: [file.id], thumbs: true } }),
  );
  assertEquals(
    (await small.json()).links[file.id],
    `signed:${thumb!.r2_key}`,
    "grids get the small copy",
  );
});

Deno.test("POST /files/links validates the body and needs a login", async () => {
  const deps = makeDeps();
  deps.r2 = fakeR2();
  const app = createApp(deps);
  const owner = await createUser("fl-val");
  const bad = await app.request(
    `${BASE}/files/links`,
    authed(owner.id, { method: "POST", json: { ids: ["not-a-uuid"] } }),
  );
  assertEquals(bad.status, 422);
  await bad.body?.cancel();
  const anon = await app.request(`${BASE}/files/links`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids: [crypto.randomUUID()] }),
  });
  assert(anon.status === 401, `expected 401, got ${anon.status}`);
  await anon.body?.cancel();
});
