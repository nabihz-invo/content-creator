import { describe, expect, it } from "vitest";
import { isStructured, parseIdea } from "./idea-text";

const sample = `Your website is more than an online brochure.

Blueprint post 01 · Educational · Static post
Main headline:
Your website is more than an online brochure.
Supporting text:
It can help visitors:
- Understand your services.
- Contact your team.
Creative direction:
Create a visual showing a brochure.
Caption direction:
A lot of businesses invest in a website.
CTA: Is your website doing enough for your business?`;

describe("parseIdea", () => {
  it("splits labelled parts and the tag line", () => {
    const d = parseIdea(sample);
    expect(d.tags).toEqual(["Blueprint post 01", "Educational", "Static post"]);
    expect(d.sections.map((s) => s.kind)).toEqual([
      "headline",
      "supporting",
      "creative",
      "caption",
      "cta",
    ]);
    expect(d.sections[1]!.lines).toEqual([
      "It can help visitors:",
      "- Understand your services.",
      "- Contact your team.",
    ]);
    expect(d.sections[4]!.lines).toEqual(["Is your website doing enough for your business?"]);
    expect(isStructured(d)).toBe(true);
  });
  it("keeps an intro that is not the headline", () => {
    const d = parseIdea("Picture: IMG-21\nHeadline:\nHi");
    expect(d.sections.map((s) => s.kind)).toEqual(["picture", "headline"]);
  });
  it("leaves plain text alone", () => {
    const d = parseIdea("Just a quick idea: post about our new menu.");
    expect(isStructured(d)).toBe(false);
    expect(d.sections).toHaveLength(1);
  });
  it("reads Arabic labels", () => {
    const d = parseIdea("العنوان:\nموقعك أكثر من كتيّب\nالدعوة: تواصل معنا");
    expect(d.sections.map((s) => s.kind)).toEqual(["headline", "cta"]);
  });
});
