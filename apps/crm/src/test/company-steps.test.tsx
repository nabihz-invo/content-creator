import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StepTracker } from "@/features/company/StepTracker";
import {
  allowedDecisions,
  plainTitle,
  statusKey,
  stepIndex,
  usesRevision,
} from "@/features/company/steps";
import { I18nProvider } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";

afterEach(cleanup);

describe("company steps (P8-T15)", () => {
  it("orders the five steps; a cancelled post has none", () => {
    expect(stepIndex("idea")).toBe(0);
    expect(stepIndex("ready")).toBe(4);
    expect(stepIndex("cancelled")).toBe(-1);
  });

  it("lets each role do what the database allows", () => {
    expect(allowedDecisions("admin", "idea")).toEqual([
      "approved",
      "changes_requested",
      "declined",
    ]);
    expect(allowedDecisions("editor", "post")).toEqual([
      "approved",
      "changes_requested",
      "declined",
    ]);
    // Reviewers can't start or stop a post (it uses the quota).
    expect(allowedDecisions("reviewer", "idea")).toEqual([]);
    expect(allowedDecisions("reviewer", "plan")).toEqual(["approved", "changes_requested"]);
    expect(allowedDecisions("viewer", "plan")).toEqual([]);
    expect(allowedDecisions("client", "post")).toEqual([]);
    expect(allowedDecisions("admin", "ready")).toEqual([]);
    expect(allowedDecisions(null, "plan")).toEqual([]);
  });

  it("counts revisions after the idea only", () => {
    expect(usesRevision("idea")).toBe(false);
    expect(["plan", "visuals", "post"].every((s) => usesRevision(s as "plan"))).toBe(true);
  });

  it("has a plain sentence for every step and state", () => {
    for (const step of ["idea", "plan", "visuals", "post", "ready", "cancelled"] as const)
      for (const state of ["your_turn", "working", "done", "stopped"] as const)
        expect(en[statusKey(step, state)], `${step}/${state}`).toBeTruthy();
    expect(statusKey("plan", "working")).toBe("company.status.plan.working");
    expect(statusKey("cancelled", "stopped")).toBe("company.status.stopped");
  });

  it("drops the plan code from titles", () => {
    expect(plainTitle("EDU-01 — Count stock in 5 minutes")).toBe("Count stock in 5 minutes");
    expect(plainTitle("IDEA-141: One transfer")).toBe("One transfer");
    expect(plainTitle("A plain idea")).toBe("A plain idea");
    expect(plainTitle("E2E-01 — Weekly stock report")).toBe("Weekly stock report");
    expect(plainTitle("E2E idea: count stock")).toBe("E2E idea: count stock");
  });

  it("marks done, current and later steps", () => {
    render(
      <I18nProvider>
        <StepTracker step="visuals" state="your_turn" />
      </I18nProvider>,
    );
    const items = screen.getAllByRole("listitem");
    expect(items.map((li) => li.getAttribute("data-state"))).toEqual([
      "done",
      "done",
      "your_turn",
      "todo",
      "todo",
    ]);
    expect(items[2]!.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("Visuals")).toBeTruthy();
  });

  it("shows a ready post as all done and a stopped one with nothing current", () => {
    render(
      <I18nProvider>
        <StepTracker step="ready" state="done" />
        <StepTracker step="cancelled" state="stopped" />
      </I18nProvider>,
    );
    const [ready, stopped] = screen.getAllByTestId("step-tracker");
    expect([...ready!.querySelectorAll("li")].every((li) => li.dataset.state === "done")).toBe(
      true,
    );
    expect([...stopped!.querySelectorAll("li")].every((li) => li.dataset.state === "todo")).toBe(
      true,
    );
  });
});
