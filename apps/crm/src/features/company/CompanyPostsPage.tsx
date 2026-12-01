import { useState } from "react";
import { Link } from "react-router";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { useWorkspace } from "@/lib/workspace";
import { useCompanyPosts } from "./queries";
import { StepTracker } from "./StepTracker";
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
  const { workspaceId } = useWorkspace();
  const posts = useCompanyPosts(workspaceId);
  const [showStopped, setShowStopped] = useState(false);

  if (posts.isLoading) return <ListSkeleton rows={5} />;
  if (posts.isError) return <ErrorState error={posts.error} onRetry={() => void posts.refetch()} />;
  const list = posts.data ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("company.posts.title")} subtitle={t("company.posts.description")} />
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
        className="grid gap-3 rounded-lg border bg-card px-4 py-3 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:grid-cols-[minmax(0,1fr)_18rem] sm:items-center"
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
