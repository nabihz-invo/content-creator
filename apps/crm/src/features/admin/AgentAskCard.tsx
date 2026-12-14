import { friendlyError } from "@/lib/friendly-error";
import { useMutation } from "@tanstack/react-query";
import { Bot, Loader2, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { planMonths } from "@/features/company/plan/plan-data";
import { useI18n } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import type { CompanyBrand } from "./admin-api";

type Kind = "make_month_plan" | "analyse_social";

/**
 * The team asks the agent for a company's work (P8-T32): a month plan with the team's notes, or a
 * social media analysis outside the plan's rhythm. The request goes into the same queue (ADR-0016).
 */
export function AgentAskCard({ companyId, brands }: { companyId: string; brands: CompanyBrand[] }) {
  const { t, locale } = useI18n();
  const live = brands.filter((b) => !b.archived_at);
  const months = planMonths();
  const [brand, setBrand] = useState(live[0]?.id ?? "");
  const [kind, setKind] = useState<Kind>("make_month_plan");
  const [month, setMonth] = useState(months[0]!);
  const [note, setNote] = useState("");
  const ask = useMutation({
    mutationFn: async () => {
      const payload =
        kind === "make_month_plan" ? { month, team_note: note.trim() } : { note: note.trim() };
      const { error } = await supabase.rpc("agent_request_create", {
        p_workspace_id: companyId,
        p_kind: kind,
        p_payload: payload,
        p_brand_id: brand,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNote("");
      toast.success(t("admin.ask.sent"));
    },
    onError: (e) => toast.error(friendlyError(e, locale)),
  });
  if (!live.length) return null;
  const monthName = (m: string) =>
    new Date(m + "T00:00:00").toLocaleDateString(locale === "ar" ? "ar" : "en", {
      month: "long",
      year: "numeric",
    });

  return (
    <Card data-testid="admin-agent-ask">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="size-4" />
          {t("admin.ask.title")}
        </CardTitle>
        <CardDescription>{t("admin.ask.description")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-kind">{t("admin.ask.kind")}</Label>
            <NativeSelect
              id="ask-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as Kind)}
            >
              <option value="make_month_plan">{t("plan.title")}</option>
              <option value="analyse_social">{t("social.title")}</option>
            </NativeSelect>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ask-brand">{t("social.brand")}</Label>
            <NativeSelect id="ask-brand" value={brand} onChange={(e) => setBrand(e.target.value)}>
              {live.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </NativeSelect>
          </div>
          {kind === "make_month_plan" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ask-month">{t("plan.month")}</Label>
              <NativeSelect id="ask-month" value={month} onChange={(e) => setMonth(e.target.value)}>
                {months.map((m) => (
                  <option key={m} value={m}>
                    {monthName(m)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
        </div>
        <Label htmlFor="ask-note">{t("admin.ask.note")}</Label>
        <Textarea
          id="ask-note"
          value={note}
          maxLength={4000}
          onChange={(e) => setNote(e.target.value)}
          dir="auto"
        />
        <Button className="w-fit" onClick={() => ask.mutate()} disabled={ask.isPending || !brand}>
          {ask.isPending ? <Loader2 className="animate-spin" /> : <Send />}
          {t("admin.ask.button")}
        </Button>
      </CardContent>
    </Card>
  );
}
