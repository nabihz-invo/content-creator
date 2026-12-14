import { useNavigate } from "react-router";
import { ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { CalendarMonth, LegendDot } from "@/features/calendar/CalendarMonth";
import { useI18n } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";
import type { StepState } from "../steps";
import { type CalendarCompanyPost, useCompanyCalendar } from "./delivery-data";

const DOT: Record<StepState, string> = {
  your_turn: "bg-warning",
  working: "bg-primary",
  done: "bg-success",
  stopped: "bg-muted-foreground",
};

/** The company's posts on their dates (P8-T20, reuses the publishing calendar); a click opens the post. */
export function CompanyCalendarPage() {
  const { t } = useI18n();
  const { workspaceId } = useWorkspace();
  const posts = useCompanyCalendar(workspaceId);
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("companyCalendar.title")} subtitle={t("companyCalendar.subtitle")} />
      {posts.isError ? (
        <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />
      ) : posts.isLoading ? (
        <ListSkeleton rows={6} />
      ) : (
        <CalendarMonth<CalendarCompanyPost>
          posts={posts.data ?? []}
          dot={(p) => DOT[p.post_step_state] ?? "bg-border"}
          onOpen={(p) => void navigate(`/posts/${p.id}`)}
          legend={
            <>
              <LegendDot className="bg-warning" label={t("company.group.your_turn")} />
              <LegendDot className="bg-primary" label={t("company.group.working")} />
              <LegendDot className="bg-success" label={t("company.group.done")} />
            </>
          }
        />
      )}
    </div>
  );
}
