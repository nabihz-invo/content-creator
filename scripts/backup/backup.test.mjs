import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  compareFolders,
  groupSets,
  isDue,
  listFiles,
  manifestHash,
  parseName,
  planParts,
  unsafeEntries,
} from "./backup.mjs";

test("parts stay under the cap, in path order; oversized files are left out", () => {
  const files = [
    { path: "b/2.mp4", size: 40 },
    { path: "a/1.png", size: 30 },
    { path: "c/big.mov", size: 120 },
    { path: "b/3.txt", size: 25 },
  ];
  const { parts, tooBig } = planParts(files, 60);
  assert.deepEqual(
    parts.map((p) => p.map((f) => f.path)),
    [["a/1.png"], ["b/2.mp4"], ["b/3.txt"]].map((x) => x),
  );
  assert.ok(parts.every((p) => p.reduce((n, f) => n + f.size, 0) <= 60));
  assert.deepEqual(
    tooBig.map((f) => f.path),
    ["c/big.mov"],
  );
  assert.equal(
    planParts(
      [
        { path: "x", size: 10 },
        { path: "y", size: 10 },
      ],
      60,
    ).parts.length,
    1,
  );
});

test("the manifest hash ignores order and changes with any file", () => {
  const a = [
    { path: "a", size: 1, mtime: 1 },
    { path: "b", size: 2, mtime: 2 },
  ];
  assert.equal(manifestHash(a), manifestHash([...a].reverse()));
  assert.notEqual(manifestHash(a), manifestHash([{ ...a[0], mtime: 5 }, a[1]]));
  assert.notEqual(manifestHash(a), manifestHash(a.slice(1)));
});

test("tar entries that leave the folder are caught", () => {
  assert.deepEqual(unsafeEntries(["a/b.png", "posts/", "./x"]), []);
  assert.deepEqual(unsafeEntries(["/etc/passwd", "../up", "a/../../b", "C:\\x", "ok"]), [
    "/etc/passwd",
    "../up",
    "a/../../b",
    "C:\\x",
  ]);
});

test("sets are grouped by name, newest first, complete only with every part ready", () => {
  assert.deepEqual(parseName("backup-20261216-013000-abcdef12-2of3.tar.gz"), {
    stamp: "20261216-013000",
    hash: "abcdef12",
    set: "20261216-013000-abcdef12",
    n: 2,
    of: 3,
  });
  assert.equal(parseName("post.zip"), null);
  const row = (name, status = "ready") => {
    const [, d, t] = /backup-(\d{8})-(\d{6})/.exec(name);
    const at = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4)}Z`;
    return { file_name: name, status, created_at: at };
  };
  const sets = groupSets([
    row("backup-20261215-013000-11111111-1of1.tar.gz"),
    row("backup-20261216-013000-22222222-2of2.tar.gz"),
    row("backup-20261216-013000-22222222-1of2.tar.gz"),
    row("backup-20261217-013000-33333333-1of2.tar.gz"),
    row("backup-20261214-013000-44444444-1of1.tar.gz", "pending"),
  ]);
  assert.deepEqual(
    sets.map((s) => [s.set, s.complete]),
    [
      ["20261217-013000-33333333", false],
      ["20261216-013000-22222222", true],
      ["20261215-013000-11111111", true],
      ["20261214-013000-44444444", false],
    ],
  );
  assert.deepEqual(
    sets[1].files.map((f) => f.n),
    [1, 2],
  );
});

test("sets with the same stamp are ordered by time, not by name", () => {
  const sets = groupSets([
    {
      file_name: "backup-20261215-063600-1f813bcb-1of1.tar.gz",
      status: "ready",
      created_at: "2026-12-15T06:36:00Z",
    },
    {
      file_name: "backup-20261215-063600-098f5ef3-1of1.tar.gz",
      status: "ready",
      created_at: "2026-12-15T06:36:00.500Z",
    },
  ]);
  assert.equal(sets[0].hash, "098f5ef3");
});

test("the schedule backs up at night, at most once in 20 hours, or after 36 hours", () => {
  const at = (h) => new Date(2026, 11, 16, h, 0);
  assert.equal(isDue(null, at(14)), true);
  assert.equal(isDue(new Date(2026, 11, 15, 2, 0), at(3)), true); // 25 h, at 03:00
  assert.equal(isDue(new Date(2026, 11, 15, 3, 0), at(14)), false); // 35 h, daytime
  assert.equal(isDue(new Date(2026, 11, 16, 1, 0), at(4)), false); // 3 h ago
  assert.equal(isDue(new Date(2026, 11, 14, 20, 0), at(14)), true); // 42 h
});

test("files are listed without symlinks or junk, and folders compare by content", () => {
  const root = mkdtempSync(join(tmpdir(), "bk-test-"));
  try {
    const live = join(root, "live");
    const copy = join(root, "copy");
    for (const d of [live, copy]) {
      mkdirSync(join(d, "posts", "p1"), { recursive: true });
      writeFileSync(join(d, "posts", "p1", "caption_en.txt"), "Hello");
      writeFileSync(join(d, "plan.json"), "{}");
    }
    writeFileSync(join(live, ".DS_Store"), "x");
    symlinkSync("/etc/hosts", join(live, "outside"));
    assert.deepEqual(
      listFiles(live).map((f) => f.path),
      ["plan.json", "posts/p1/caption_en.txt"],
    );
    assert.deepEqual(compareFolders(live, copy), { same: 2, missing: [], extra: [], differ: [] });
    writeFileSync(join(copy, "plan.json"), "{ }");
    writeFileSync(join(copy, "new.txt"), "x");
    assert.deepEqual(compareFolders(live, copy), {
      same: 1,
      missing: [],
      extra: ["new.txt"],
      differ: ["plan.json"],
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
