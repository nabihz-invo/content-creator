import { Link } from "react-router";
import { EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/States";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useI18n } from "@/lib/i18n";
import type { MessageKey } from "@/lib/i18n/en";
import { usePayments } from "./admin-api";
import { AdminOnly, formatDate, formatMoney } from "./parts";

function Ledger() {
  const { t, locale } = useI18n();
  const q = usePayments();
  const totals = new Map<string, number>();
  for (const p of q.data ?? [])
    if (!p.voided_at) totals.set(p.currency, (totals.get(p.currency) ?? 0) + Number(p.amount));

  return (
    <>
      <PageHeader
        title={t("admin.ledger.title")}
        subtitle={
          totals.size
            ? t("admin.ledger.total", {
                total: [...totals].map(([c, n]) => formatMoney(n, c, locale)).join(" · "),
              })
            : t("admin.ledger.subtitle")
        }
      />
      {q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isLoading ? (
        <ListSkeleton rows={4} />
      ) : !q.data?.length ? (
        <EmptyState message={t("admin.payments.none")} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("admin.ledger.invoice")}</TableHead>
              <TableHead>{t("admin.ledger.company")}</TableHead>
              <TableHead>{t("admin.payments.amount")}</TableHead>
              <TableHead>{t("admin.payments.method")}</TableHead>
              <TableHead>{t("admin.payments.paidOn")}</TableHead>
              <TableHead>{t("admin.payments.reference")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {q.data.map((p) => (
              <TableRow key={p.id}>
                <TableCell dir="ltr" className="font-medium">
                  {p.invoice_number}
                  {p.voided_at && (
                    <Badge variant="destructive" className="ms-2" title={p.void_reason ?? ""}>
                      {t("admin.payments.voided")}
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Link to={`/admin/companies/${p.workspace_id}`} className="hover:underline" dir="auto">
                    {p.company_name}
                  </Link>
                </TableCell>
                <TableCell className={p.voided_at ? "text-muted-foreground line-through" : ""}>
                  {formatMoney(Number(p.amount), p.currency, locale)}
                </TableCell>
                <TableCell>{t(`admin.method.${p.method}` as MessageKey)}</TableCell>
                <TableCell>{formatDate(p.paid_on, locale)}</TableCell>
                <TableCell dir="ltr" className="text-muted-foreground">
                  {p.reference ?? "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

export function AdminPaymentsPage() {
  return (
    <AdminOnly>
      <Ledger />
    </AdminOnly>
  );
}
