import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { Boxes, PackageCheck, TriangleAlert } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@shared/routes";
import {
  fetchAdminInventory,
  fetchAdminLowStock,
  fetchAdminOutOfStock,
} from "@/api/admin";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { formatMoney } from "@shared/currency";

type InventoryTableItem = {
  id: number;
  name: string;
  stock: number;
  priceCents: number;
  currency: string;
  threshold?: number;
};

function InventoryTable({
  title,
  items,
  isLoading,
  emptyMessage,
  testId,
}: {
  title: string;
  items: InventoryTableItem[];
  isLoading: boolean;
  emptyMessage: string;
  testId: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-sm border border-border bg-card overflow-hidden"
    >
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <h2 className="font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground font-mono">
          {isLoading ? "…" : items.length}
        </span>
      </div>
      {isLoading ? (
        <div className="space-y-3 p-5">
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-8 w-full" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="py-12 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/20">
                <th scope="col" className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">ID</th>
                <th scope="col" className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Product</th>
                <th scope="col" className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Stock</th>
                <th scope="col" className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((item) => (
                <tr key={item.id} data-testid={`${testId}-${item.id}`}>
                  <td className="px-5 py-3 font-mono text-xs text-muted-foreground">{item.id}</td>
                  <td className="px-5 py-3 font-medium">{item.name}</td>
                  <td className="px-5 py-3 text-right font-mono">
                    <span className={item.stock === 0 ? "text-destructive" : "text-yellow-600 dark:text-yellow-400"}>
                      {item.stock}
                    </span>
                    {item.threshold !== undefined && (
                      <span className="ml-1 text-xs text-muted-foreground">
                        / {item.threshold}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-right font-mono">
                    {formatMoney(item.priceCents, item.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </motion.section>
  );
}

export function InventoryTab() {
  const inventoryQuery = useQuery({
    queryKey: [api.admin.inventory.path],
    queryFn: fetchAdminInventory,
  });
  const lowStockQuery = useQuery({
    queryKey: [api.admin.lowStock.path],
    queryFn: fetchAdminLowStock,
  });
  const outOfStockQuery = useQuery({
    queryKey: [api.admin.outOfStock.path],
    queryFn: fetchAdminOutOfStock,
  });

  const inventory = inventoryQuery.data ?? [];
  const lowStock = lowStockQuery.data ?? [];
  const outOfStock = outOfStockQuery.data ?? [];
  const queries = [inventoryQuery, lowStockQuery, outOfStockQuery];
  const hasError = queries.some((query) => query.isError);
  const isLoading = queries.some((query) => query.isLoading);

  if (hasError) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-medium">Inventory</h1>
        <QueryErrorState
          onRetry={() => Promise.all(queries.map((query) => query.refetch()))}
          className="py-16"
        />
      </div>
    );
  }

  const summary = [
    { label: "Total products", value: inventory.length, icon: Boxes },
    { label: "Low stock", value: lowStock.length, icon: PackageCheck },
    { label: "Out of stock", value: outOfStock.length, icon: TriangleAlert },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-mono uppercase tracking-widest text-accent mb-1">Stock control</p>
        <h1 className="font-display text-3xl font-medium">Inventory</h1>
        <p className="text-muted-foreground text-sm mt-1">Stock levels and availability across products.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {summary.map(({ label, value, icon: Icon }) => (
          <div key={label} className="p-5 rounded-sm border border-border bg-card">
            <div className="flex items-center justify-between">
              <p className="text-xs font-mono uppercase tracking-widest text-muted-foreground">{label}</p>
              <Icon className="h-4 w-4 text-muted-foreground" />
            </div>
            {isLoading ? (
              <Skeleton className="mt-3 h-8 w-16" />
            ) : (
              <p className="mt-3 text-2xl font-bold font-display">{value}</p>
            )}
          </div>
        ))}
      </div>

      <InventoryTable
        title="All products"
        items={inventory}
        isLoading={inventoryQuery.isLoading}
        emptyMessage="No products found."
        testId="inventory-row"
      />
      <InventoryTable
        title="Low stock (threshold shown per item)"
        items={lowStock}
        isLoading={lowStockQuery.isLoading}
        emptyMessage="No products are low on stock."
        testId="low-stock-row"
      />
      <InventoryTable
        title="Out of stock"
        items={outOfStock.map((item) => ({ ...item, stock: 0 }))}
        isLoading={outOfStockQuery.isLoading}
        emptyMessage="All products are in stock."
        testId="out-of-stock-row"
      />
    </div>
  );
}
