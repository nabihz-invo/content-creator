import { describe, expect, it } from "vitest";
import { cleanKit, EMPTY_KIT, kitFromBrand, withType } from "@/features/company/setup/setup-data";

describe("company setup (P8-T16)", () => {
  it("reads the wizard's part of a brand and ignores the rest", () => {
    const kit = kitFromBrand({
      id: "b",
      name: "Cedar",
      default_language: "ar",
      brand_settings: {
        languages: ["ar", "en", "fr"],
        audiences: [{ name: "Restaurants", description: "Bulk buyers", id: "x" }],
        voice: { tone: "Warm", dont: ["cheap"], personality: "kept by the team" },
        palette: [{ name: "Green", hex: "#1F6F43", role: "Main" }],
        typography: { heading_font: "Tajawal" },
        claims: { permitted: ["x"] },
      },
    });
    expect(kit.languages).toEqual(["ar", "en"]);
    expect(kit.default_language).toBe("ar");
    expect(kit.audiences).toEqual([{ name: "Restaurants", description: "Bulk buyers" }]);
    expect(kit.voice).toEqual({ tone: "Warm", dont: ["cheap"] });
    expect(kit.typography).toEqual({ heading_font: "Tajawal", body_font: "", arabic_font: "" });
    expect(kitFromBrand(undefined)).toEqual(EMPTY_KIT);
  });

  it("drops empty rows before saving", () => {
    const k = cleanKit({
      ...EMPTY_KIT,
      name: "  Cedar ",
      audiences: [
        { name: " ", description: "x" },
        { name: "Cafés", description: "" },
      ],
      voice: { tone: " Warm ", dont: ["cheap", " ", " fake"] },
      palette: [
        { name: "a", hex: "", role: "" },
        { name: "b", hex: " #000000 ", role: "" },
      ],
    });
    expect(k.name).toBe("Cedar");
    expect(k.audiences).toEqual([{ name: "Cafés", description: "" }]);
    expect(k.voice).toEqual({ tone: "Warm", dont: ["cheap", "fake"] });
    expect(k.palette).toEqual([{ name: "b", hex: "#000000", role: "" }]);
  });

  it("gives fonts a type when the browser sends none", () => {
    expect(withType(new File(["x"], "Brand.woff2")).type).toBe("font/woff2");
    expect(withType(new File(["x"], "logo.png", { type: "image/png" })).type).toBe("image/png");
    expect(withType(new File(["x"], "notes.xyz")).type).toBe("");
  });
});
