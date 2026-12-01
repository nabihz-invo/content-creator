import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { localSourceStore, versionPath } from "../src/source-store.ts";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";

function src(root: string, marker: string) {
  const d = mkdtempSync(join(root, "src-"));
  mkdirSync(join(d, "lib"));
  writeFileSync(join(d, "index.html"), `<h1>${marker}</h1>`);
  writeFileSync(join(d, "lib/runtime.js"), "export {}");
  writeFileSync(join(d, "not-kept.txt"), "scratch");
  return d;
}

test("versions are saved under clients/<slug>/creatives/<project>/v<n> and loaded back", async () => {
  const content = mkdtempSync(join(tmpdir(), "cc-src-"));
  const store = localSourceStore(content);
  const files = ["index.html", "lib/runtime.js"];

  const a = await store.save({ files, sourceDir: src(content, "A1"), companySlug: "acme", projectId: P1, version: 1 });
  const b = await store.save({ files, sourceDir: src(content, "B1"), companySlug: "beta-co", projectId: P2, version: 1 });
  assert.equal(a.path, `clients/acme/creatives/${P1}/v1`);
  assert.equal(b.path, `clients/beta-co/creatives/${P2}/v1`);
  assert.ok(!existsSync(join(content, a.path, "not-kept.txt")), "only the listed files are kept");

  const out = mkdtempSync(join(content, "out-"));
  await store.load({ path: a.path, dest: out });
  assert.equal(readFileSync(join(out, "index.html"), "utf8"), "<h1>A1</h1>");
  assert.equal(readFileSync(join(out, "lib/runtime.js"), "utf8"), "export {}");

  // A retried version replaces the failed attempt's folder; other versions are untouched.
  await store.save({ files, sourceDir: src(content, "A1b"), companySlug: "acme", projectId: P1, version: 1 });
  await store.save({ files, sourceDir: src(content, "A2"), companySlug: "acme", projectId: P1, version: 2 });
  assert.equal(readFileSync(join(content, a.path, "index.html"), "utf8"), "<h1>A1b</h1>");
  assert.equal(readFileSync(join(content, `clients/acme/creatives/${P1}/v2/index.html`), "utf8"), "<h1>A2</h1>");
});

test("paths outside a company's folder are refused", async () => {
  const content = mkdtempSync(join(tmpdir(), "cc-src-"));
  const store = localSourceStore(content);
  const dest = mkdtempSync(join(content, "out-"));
  for (const path of [
    `projects/${P1}/v1`, // the retired Git layout
    `clients/acme/creatives/${P1}/v1/../../../beta-co/creatives/${P2}/v1`,
    `clients/../acme/creatives/${P1}/v1`,
    `clients/ACME/creatives/${P1}/v1`,
    `/etc/passwd`,
  ])
    await assert.rejects(store.load({ path, dest }), /not a creative source path|outside/);
  assert.throws(() => versionPath("../x", P1, 1));
  assert.throws(() => versionPath("acme", "../../x", 1));
  assert.throws(() => versionPath("acme", P1, 0));
  await assert.rejects(store.load({ path: `clients/acme/creatives/${P1}/v9`, dest }), /missing/);
});

test("a company folder linked to another company's folder is refused", async (t) => {
  const content = mkdtempSync(join(tmpdir(), "cc-src-"));
  const store = localSourceStore(content);
  await store.save({ files: ["index.html"], sourceDir: src(content, "B"), companySlug: "beta-co", projectId: P2, version: 1 });
  mkdirSync(join(content, "clients/acme"), { recursive: true });
  try {
    symlinkSync(join(content, "clients/beta-co/creatives"), join(content, "clients/acme/creatives"), "junction");
  } catch {
    t.skip("cannot create links here");
    return;
  }
  await assert.rejects(
    store.load({ path: `clients/acme/creatives/${P2}/v1`, dest: mkdtempSync(join(content, "out-")) }),
    /outside/,
  );
});
