import { Check } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { type PostStep, STEPS, type StepState, stepIndex } from "./steps";

/** Idea → Plan → Visuals → Post → Ready, with the current step marked (P8-T15). */
export function StepTracker({
  step,
  state,
  compact = false,
}: {
  step: PostStep;
  state: StepState;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const current = stepIndex(step);
  const stopped = state === "stopped";
  return (
    <ol
      className={cn("flex w-full items-start", compact ? "gap-1" : "gap-2")}
      aria-label={t("company.steps")}
      data-testid="step-tracker"
    >
      {STEPS.map((s, i) => {
        const done = !stopped && (i < current || (s === "ready" && state === "done"));
        const here = !stopped && i === current && state !== "done";
        return (
          <li
            key={s}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
            aria-current={here ? "step" : undefined}
            data-step={s}
            data-state={done ? "done" : here ? state : "todo"}
          >
            <div className="flex w-full items-center">
              <span
                className={cn(
                  "h-0.5 flex-1",
                  i === 0 ? "invisible" : done || here ? "bg-primary" : "bg-border",
                )}
              />
              <span
                className={cn(
                  "grid shrink-0 place-items-center rounded-full border-2 font-semibold",
                  compact ? "size-5 text-[10px]" : "size-8 text-xs",
                  done && "border-primary bg-primary text-primary-foreground",
                  here && state === "your_turn" && "border-warning bg-warning/15 text-foreground",
                  here && state === "working" && "border-primary bg-primary/10 text-primary",
                  !done && !here && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className={compact ? "size-3" : "size-4"} /> : i + 1}
              </span>
              <span
                className={cn(
                  "h-0.5 flex-1",
                  i === STEPS.length - 1 ? "invisible" : done ? "bg-primary" : "bg-border",
                )}
              />
            </div>
            <span
              className={cn(
                "truncate text-center",
                compact ? "text-[10px]" : "text-xs",
                here ? "font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              {t(`company.step.${s}`)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
