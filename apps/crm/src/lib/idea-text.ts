/**
 * Reads the structure out of an idea's text so it can be shown as labelled sections
 * ("Main headline:", "Supporting text:", "Creative direction:", "CTA: …" and their Arabic forms).
 * Text that has no known labels comes back as one plain section. Idea text is data: it is only split, never run.
 */
export type IdeaSectionKind =
  | "headline"
  | "supporting"
  | "creative"
  | "caption"
  | "cta"
  | "picture"
  | "hook"
  | "slides"
  | "script"
  | "hashtags"
  | "notes";

export interface IdeaSection {
  kind: IdeaSectionKind | "text";
  /** The label as written in the idea (for unknown wording the kind still decides the icon). */
  label: string | null;
  lines: string[];
}

export interface IdeaDoc {
  /** "Blueprint post 01 · Educational · Static post" split into its parts. */
  tags: string[];
  sections: IdeaSection[];
}

const LABELS: [IdeaSectionKind, RegExp][] = [
  ["headline", /^(main\s+)?head(line|ing)s?$|^title$|^العنوان(\s+الرئيسي)?$/i],
  [
    "supporting",
    /^(supporting|body|sub(-|\s)?)\s*(text|copy|headline)?$|^النص(\s+الداعم|\s+المساند)?$/i,
  ],
  [
    "creative",
    /^(creative|visual|design|image)\s+(direction|idea|brief)$|^visual$|^التوجيه\s+(الإبداعي|البصري)$|^الفكرة\s+البصرية$/i,
  ],
  ["caption", /^caption(\s+direction)?$|^(اتجاه|توجيه)?\s*الكابشن$|^التعليق$/i],
  ["cta", /^(cta|call\s+to\s+action)$|^الدعوة(\s+لاتخاذ\s+إجراء)?$/i],
  ["picture", /^(picture|photo|image)s?$|^الصورة$/i],
  ["hook", /^hook$|^الافتتاحية$/i],
  ["slides", /^(slides?|slide\s+\d+)$|^الشرائح$|^شريحة\s*\d+$/i],
  ["script", /^(script|voice\s*over|vo)$|^السكربت$|^التعليق\s+الصوتي$/i],
  ["hashtags", /^hashtags?$|^الوسوم$/i],
  ["notes", /^notes?$|^ملاحظات$/i],
];

function kindOf(label: string): IdeaSectionKind | null {
  const l = label.trim();
  for (const [kind, re] of LABELS) if (re.test(l)) return kind;
  return null;
}

const TAG_LINE = /^[^:]{2,80}(\s·\s[^:]{2,40}){1,4}$/;

export function parseIdea(text: string): IdeaDoc {
  const tags: string[] = [];
  const sections: IdeaSection[] = [];
  let cur: IdeaSection = { kind: "text", label: null, lines: [] };
  const push = () => {
    while (cur.lines.length && !cur.lines[cur.lines.length - 1]!.trim()) cur.lines.pop();
    if (cur.lines.length || cur.label) sections.push(cur);
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const m = /^([^:：]{1,40})[:：]\s*(.*)$/.exec(line);
    const kind = m ? kindOf(m[1]!) : null;
    if (m && kind) {
      push();
      cur = { kind, label: m[1]!.trim(), lines: m[2] ? [m[2]] : [] };
      continue;
    }
    if (!tags.length && !sections.length && TAG_LINE.test(line)) {
      tags.push(...line.split(" · ").map((s) => s.trim()));
      continue;
    }
    if (!line && !cur.lines.length) continue;
    cur.lines.push(line);
  }
  push();
  // An intro that only repeats the headline adds nothing.
  const head = sections.find((s) => s.kind === "headline");
  if (head && sections[0]?.kind === "text") {
    const intro = sections[0].lines.join(" ").trim();
    if (intro && intro === head.lines.join(" ").trim()) sections.shift();
  }
  return { tags, sections };
}

/** True when the text has labelled parts worth showing as sections. */
export function isStructured(doc: IdeaDoc) {
  return doc.tags.length > 0 || doc.sections.some((s) => s.kind !== "text");
}
