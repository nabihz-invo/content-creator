import {
  AlignLeft,
  Check,
  Clapperboard,
  Hash,
  Image,
  Layers,
  type LucideIcon,
  Megaphone,
  MessageSquareText,
  MousePointerClick,
  NotebookPen,
  Palette,
  Sparkles,
  Type,
} from "lucide-react";
import { useMemo } from "react";
import { textDir } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { type IdeaSection, isStructured, parseIdea } from "@/lib/idea-text";
import { cn } from "@/lib/utils";

const ICON: Record<IdeaSection["kind"], LucideIcon> = {
  headline: Type,
  supporting: AlignLeft,
  creative: Palette,
  caption: MessageSquareText,
  cta: MousePointerClick,
  picture: Image,
  hook: Sparkles,
  slides: Layers,
  script: Clapperboard,
  hashtags: Hash,
  notes: NotebookPen,
  text: Megaphone,
};

/** Wide parts take the full row; the shorter directions sit side by side. */
const FULL = new Set<IdeaSection["kind"]>([
  "headline",
  "caption",
  "cta",
  "text",
  "slides",
  "script",
]);

/**
 * An idea's text shown as labelled sections with icons (P8-T36): the tag line as chips, the
 * headline large, bullet lines as a checklist, the call to action highlighted. Plain text without
 * labels is shown as it was written.
 */
export function IdeaView({ text, className }: { text: string; className?: string }) {
  const doc = useMemo(() => parseIdea(text), [text]);
  if (!isStructured(doc))
    return (
      <p className={cn("leading-relaxed whitespace-pre-wrap", className)} dir={textDir(text)}>
        {text}
      </p>
    );
  return (
    <div
      className={cn("flex flex-col gap-4", className)}
      dir={textDir(text)}
      data-testid="idea-view"
    >
      {doc.tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {doc.tags.map((tag, i) => (
            <span
              key={tag}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs",
                i === 0
                  ? "border-primary/30 bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground",
              )}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      <div className="stagger grid gap-3 md:grid-cols-2">
        {doc.sections.map((s, i) => (
          <Section key={i} section={s} />
        ))}
      </div>
    </div>
  );
}

function Section({ section: s }: { section: IdeaSection }) {
  const { t } = useI18n();
  const Icon = ICON[s.kind];
  const heading = s.kind === "text" ? s.label : t(`idea.section.${s.kind}`);
  const cta = s.kind === "cta";
  const head = s.kind === "headline";
  return (
    <section
      className={cn(
        "rounded-[16px] border p-4",
        FULL.has(s.kind) && "md:col-span-2",
        cta ? "border-primary/25 bg-primary/[0.07]" : "glass-panel",
      )}
      data-kind={s.kind}
    >
      {heading && (
        <h3 className="mb-2.5 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <span
            className={cn(
              "grid size-7 place-items-center rounded-full",
              cta ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
            )}
          >
            <Icon className="size-3.5" />
          </span>
          {heading}
        </h3>
      )}
      <Body lines={s.lines} big={head} strong={cta} />
    </section>
  );
}

/** Lines in order; runs of "- " lines become a checklist. */
function Body({ lines, big, strong }: { lines: string[]; big: boolean; strong: boolean }) {
  const blocks: (string | string[])[] = [];
  for (const l of lines) {
    const item = /^[-•*–]\s+(.*)$/.exec(l);
    if (item) {
      const last = blocks[blocks.length - 1];
      if (Array.isArray(last)) last.push(item[1]!);
      else blocks.push([item[1]!]);
    } else blocks.push(l);
  }
  return (
    <div
      className={cn(
        "flex flex-col gap-1.5 leading-relaxed",
        big ? "text-xl font-semibold tracking-tight text-foreground sm:text-2xl" : "text-sm",
        strong && "text-base font-medium",
      )}
    >
      {blocks.map((b, i) =>
        Array.isArray(b) ? (
          <ul key={i} className="flex flex-col gap-1.5 py-0.5">
            {b.map((x, k) => (
              <li key={k} className="flex items-start gap-2" dir="auto">
                <Check className="mt-1 size-3.5 shrink-0 text-primary" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        ) : b ? (
          <p key={i} dir="auto">
            {b}
          </p>
        ) : (
          <div key={i} className="h-1" />
        ),
      )}
    </div>
  );
}
