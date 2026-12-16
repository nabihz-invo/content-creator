import { useState } from "react";
import { Building2 } from "lucide-react";
import { Link } from "react-router";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyPosts } from "./queries";
import { useCompanyProfile } from "./setup/setup-data";
import { StepTracker } from "./StepTracker";
import { IdeaActions } from "./ideas/IdeaActions";
import { UsageCard } from "./UsageCard";
import { type CompanyPost, plainTitle, statusKey, type StepState } from "./steps";

const GROUPS: StepState[] = ["your_turn", "working", "done", "stopped"];
export const STATE_BADGE: Record<StepState, "warning" | "secondary" | "success" | "outline"> = {
  your_turn: "warning",
  working: "secondary",
  done: "success",
  stopped: "outline",
};

/** All of the company's posts, grouped by whose turn it is (P8-T15). */
export function CompanyPostsPage() {
  const { t } = useI18n();
  const { workspaceId, role } = useWorkspace();
  const posts = useCompanyPosts(workspaceId);
  const profile = useCompanyProfile(workspaceId);
  const needsSetup = role === "admin" && !!profile.data && !profile.data.onboarded_at;
  const [showStopped, setShowStopped] = useState(false);

  if (posts.isLoading) return <ListSkeleton rows={5} />;
  if (posts.isError) return <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />;
  const list = posts.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("company.posts.title")} subtitle={t("company.posts.description")} />
      <UsageCard workspaceId={workspaceId} />
      <IdeaActions />
      {needsSetup && (
        <Link
          to="/setup"
          data-testid="setup-banner"
          className="flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm hover:bg-primary/10"
        >
          <Building2 className="size-5 shrink-0 text-primary" />
          <span className="flex-1">
            <span className="font-medium">{t("setup.banner.title")}</span>{" "}
            <span className="text-muted-foreground">{t("setup.banner.body")}</span>
          </span>
          <span className="font-medium text-primary">{t("setup.banner.action")}</span>
        </Link>
      )}
      {list.length === 0 && <EmptyState message={t("company.posts.empty")} />}
      {GROUPS.map((g) => {
        const items = list.filter((p) => p.post_step_state === g);
        if (!items.length) return null;
        if (g === "stopped" && !showStopped)
          return (
            <Button
              key={g}
              variant="ghost"
              size="sm"
              className="w-fit"
              onClick={() => setShowStopped(true)}
            >
              {t("company.posts.showStopped", { n: items.length })}
            </Button>
          );
        return (
          <section key={g} className="flex flex-col gap-2" data-testid={`group-${g}`}>
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              {t(`company.group.${g}`)}
              <Badge variant={STATE_BADGE[g]}>{items.length}</Badge>
            </h2>
            <ul className="flex flex-col gap-2">
              {items.map((p) => (
                <PostRow key={p.id} post={p} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function PostRow({ post }: { post: CompanyPost }) {
  const { t } = useI18n();
  return (
    <li>
      <Link
        to={`/posts/${post.id}`}
        className="grid gap-3 rounded-[14px] border glass-panel px-4 py-3 text-sm transition-colors hover:bg-[color-mix(in_srgb,var(--card)_75%,transparent)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_18rem] sm:items-center"
      >
        <div className="min-w-0">
          <div className="truncate font-medium" dir="auto">
            {plainTitle(post.title)}
          </div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">
            {t(statusKey(post.post_step, post.post_step_state))}
            {post.brands?.name ? ` · ${post.brands.name}` : ""}
          </div>
        </div>
        <StepTracker step={post.post_step} state={post.post_step_state} compact />
      </Link>
    </li>
  );
}
