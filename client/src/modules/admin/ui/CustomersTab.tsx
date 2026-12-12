import { useState } from "react";
import { motion } from "framer-motion";
import { Search, UserRound } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminCustomers } from "../hooks/use-admin";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { ListPagination } from "@/shared/components/ListPagination";
import { formatDate } from "@/lib/intl";
import { useTranslation } from "react-i18next";

export function CustomersTab() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const pageSize = 25;
  const { data, isLoading, isError, refetch } = useAdminCustomers(page, pageSize, search.trim());
  const customers = data?.customers ?? [];

  if (isError) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-medium">{t("admin.customers")}</h1>
        <QueryErrorState onRetry={refetch} className="py-16" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <p className="text-xs font-mono uppercase tracking-widest text-accent mb-1">{t("admin.community")}</p>
        <h1 className="font-display text-3xl font-medium">{t("admin.customers")}</h1>
        <p className="text-muted-foreground text-sm mt-1">
          {isLoading ? t("admin.loading") : t("admin.registeredCustomers", { count: data?.total ?? 0 })}
        </p>
      </motion.div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
        <input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
          placeholder={t("admin.searchCustomers")}
          data-testid="input-customer-search"
          className="h-9 w-full rounded-sm border border-border bg-secondary/40 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/30"
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="overflow-hidden rounded-sm border border-border bg-card"
      >
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-secondary/20">
              <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.customer")}</th>
              <th className="hidden px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground md:table-cell">{t("admin.email")}</th>
              <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("admin.orders")}</th>
              <th className="hidden px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground sm:table-cell">{t("admin.joined")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading
              ? Array.from({ length: 3 }).map((_, index) => (
                  <tr key={index}>
                    <td className="px-5 py-4"><Skeleton className="h-8 w-32" /></td>
                    <td className="hidden px-5 py-4 md:table-cell"><Skeleton className="h-4 w-40" /></td>
                    <td className="px-5 py-4"><Skeleton className="ml-auto h-4 w-8" /></td>
                    <td className="hidden px-5 py-4 sm:table-cell"><Skeleton className="ml-auto h-4 w-24" /></td>
                  </tr>
                ))
              : customers.map((customer) => (
                  <tr key={customer.id} data-testid={`customer-row-${customer.id}`} className="hover:bg-secondary/20">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-secondary text-xs font-bold text-muted-foreground">
                          {customer.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium">{customer.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {customer.username ? `@${customer.username}` : t("admin.customerNumber", { count: customer.id })}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-5 py-4 text-muted-foreground md:table-cell">
                      {customer.email ?? "—"}
                    </td>
                    <td className="px-5 py-4 text-right font-mono">{customer.orderCount}</td>
                    <td className="hidden px-5 py-4 text-right text-muted-foreground sm:table-cell">
                      {formatDate(customer.createdAt)}
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
        {!isLoading && customers.length === 0 && (
          <div className="py-16 text-center">
            <UserRound className="mx-auto mb-3 h-8 w-8 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">{t("admin.noCustomers")}</p>
          </div>
        )}
      </motion.div>

      {!isLoading && data && (
        <ListPagination
          page={page}
          pageSize={pageSize}
          total={data.total}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
