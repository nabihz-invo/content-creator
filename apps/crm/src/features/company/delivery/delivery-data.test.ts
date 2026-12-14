import { describe, expect, it } from "vitest";
import type { StoredFile } from "@/lib/files";
import { groupDelivery } from "./delivery-data";

const f = (id: string, mime: string, language: string | null, status: StoredFile["status"] = "ready") =>
  ({ id, mime_type: mime, language, status, file_name: id }) as StoredFile;

describe("groupDelivery", () => {
  it("keeps the zip apart and orders English, Arabic, both", () => {
    const g = groupDelivery([f("ar1", "image/png", "ar"), f("all", "video/mp4", null), f("z", "application/zip", null), f("en1", "image/png", "en")]);
    expect(g.zip?.id).toBe("z");
    expect(g.languages.map((x) => [x.language, x.files.map((y) => y.id)])).toEqual([
      ["en", ["en1"]],
      ["ar", ["ar1"]],
      [null, ["all"]],
    ]);
  });
  it("prefers a ready zip", () => {
    expect(groupDelivery([f("old", "application/zip", null, "expired"), f("new", "application/zip", null)]).zip?.id).toBe("new");
  });
});
