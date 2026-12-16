import { Languages, Layers, MailCheck } from "lucide-react";
import { Backdrop } from "@/components/layout/GlassShell";
import { loadGlass } from "@/lib/glass";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { supabaseConfigured } from "@/lib/supabase";

export function LoginPage() {
  const { t, locale, setLocale } = useI18n();
  const { signInWithEmail } = useAuth();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setState("sending");
    try {
      await signInWithEmail(email.trim());
      setState("sent");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  }

  return (
    <div className="relative isolate grid min-h-dvh place-items-center px-4">
      <Backdrop mode={loadGlass().backdrop} />
      <div className="reveal w-full max-w-sm">
        <div className="glass mb-4 flex items-center justify-between rounded-[18px] py-2 ps-3 pe-2">
          <div className="flex items-center gap-2.5">
            <span className="grid size-[30px] place-items-center rounded-[9px] bg-primary text-primary-foreground">
              <Layers className="size-[17px]" strokeWidth={1.7} aria-hidden="true" />
            </span>
            <div className="font-semibold">{t("app.name")}</div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setLocale(locale === "ar" ? "en" : "ar")}
          >
            <Languages />
            {t("lang.switch")}
          </Button>
        </div>
        <Card className="glass rounded-[24px] [background:color-mix(in_srgb,var(--card)_calc((.25+var(--glass-opacity)*.6)*100%),transparent)]">
          <CardHeader>
            <CardTitle className="text-xl">{t("auth.title")}</CardTitle>
            <CardDescription>{t("auth.subtitle")}</CardDescription>
          </CardHeader>
          <CardContent>
            {!supabaseConfigured && (
              <p className="mb-4 rounded-md bg-warning/15 p-3 text-sm">{t("auth.notConfigured")}</p>
            )}
            {state === "sent" ? (
              <div className="flex items-start gap-3 rounded-md bg-success/10 p-4 text-sm">
                <MailCheck className="mt-0.5 size-4 shrink-0 text-success" />
                {t("auth.sent")}
              </div>
            ) : (
              <form onSubmit={onSubmit} className="flex flex-col gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">{t("auth.email")}</Label>
                  <Input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <Button type="submit" disabled={state === "sending" || !email}>
                  {state === "sending" ? t("common.loading") : t("auth.send")}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
