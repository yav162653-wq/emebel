import { useState } from "react";
import { motion } from "framer-motion";
import { Check, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useFurniture } from "@/modules/furniture/hooks/use-furniture";
import { useAdminProductArchive, useAdminProductUpdate } from "../hooks/use-admin";
import { cn } from "@/lib/utils";
import type { Product } from "@shared/schema";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { CreateProductDialog } from "./CreateProductDialog";
import { EditProductDialog } from "./EditProductDialog";
import { formatMoney } from "@shared/currency";
import { PRODUCT_CATEGORIES } from "@shared/routes";
import { useTranslation } from "react-i18next";

function StockEditor({
  product,
  onSave,
  isPending,
}: {
  product: Product;
  onSave: (id: number, stock: number) => void;
  isPending: boolean;
}) {
  const { t } = useTranslation()
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(product.stock));

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <span className={cn(
          "font-mono text-sm font-semibold",
          product.stock === 0 ? "text-destructive" :
          product.stock <= 5  ? "text-yellow-600 dark:text-yellow-400" :
          "text-green-600 dark:text-green-400"
        )}>
          {product.stock}
        </span>
        <button
          onClick={() => { setValue(String(product.stock)); setEditing(true); }}
          className="p-1 rounded-sm text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors opacity-0 group-hover:opacity-100"
          data-testid={`button-edit-stock-${product.id}`}
          aria-label={t("admin.editStockFor", { name: product.name })}
        >
          <Pencil className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-1">
      <Input
        type="number"
        value={value}
        min={0}
        onChange={(e) => setValue(e.target.value)}
        className="h-7 w-16 text-xs font-mono px-2"
        autoFocus
        data-testid={`input-stock-${product.id}`}
      />
      <button
        disabled={isPending}
        onClick={() => {
          const n = parseInt(value, 10);
          if (!isNaN(n) && n >= 0) onSave(product.id, n);
          setEditing(false);
        }}
        className="p-1 rounded-sm text-green-600 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors"
        data-testid={`button-save-stock-${product.id}`}
        aria-label={t("common.save")}
      >
        <Check className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={() => setEditing(false)}
        className="p-1 rounded-sm text-muted-foreground hover:bg-secondary/50 transition-colors"
        aria-label={t("common.cancel")}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

const CATEGORIES = ["All", ...PRODUCT_CATEGORIES];

export function ProductsTab() {
  const { t } = useTranslation()
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [productToEdit, setProductToEdit] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const {
    data: products,
    total,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useFurniture({
    limit: 25,
    category: category === "All" ? undefined : category,
    search: search.trim() || undefined,
  });
  const updateProduct = useAdminProductUpdate();
  const archiveProduct = useAdminProductArchive();
  const productItems = products ?? [];

  if (isError) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-medium">{t("admin.products")}</h1>
        <QueryErrorState onRetry={refetch} className="py-16" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-accent mb-1">{t("admin.catalog")}</p>
          <h1 className="font-display text-3xl font-medium">{t("admin.products")}</h1>
          <p className="text-muted-foreground text-sm mt-1">
            {t("admin.manageProducts", { count: total ?? 0 })}
          </p>
        </div>
        <Button onClick={() => setCreateDialogOpen(true)} data-testid="button-add-product">
          <Plus className="h-4 w-4" />
          {t("admin.addProductButton")}
        </Button>
      </motion.div>
      <CreateProductDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      <EditProductDialog
        product={productToEdit}
        open={productToEdit !== null}
        onOpenChange={(open) => {
          if (!open) setProductToEdit(null);
        }}
      />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder={t("admin.searchProducts")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
            data-testid="input-product-search"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              data-testid={`filter-category-${cat}`}
              className={cn(
                "px-3 py-1.5 rounded-sm text-xs font-medium transition-colors",
                category === cat
                  ? "bg-accent text-accent-foreground"
                  : "bg-secondary/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
              )}
            >
              {cat === "All" ? t("nav.all") : t(`nav.${cat.toLowerCase()}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="rounded-sm border border-border bg-card overflow-hidden"
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/20">
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider w-12">#</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t("admin.product")}</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden md:table-cell">{t("admin.category")}</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden xl:table-cell">{t("admin.materialColumn")}</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden xl:table-cell">{t("admin.originColumn")}</th>
                <th className="text-left px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider hidden 2xl:table-cell">{t("admin.colors")}</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t("admin.price")}</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t("admin.stock")}</th>
                <th className="text-right px-5 py-3 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{t("admin.actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td className="px-5 py-3.5"><Skeleton className="h-4 w-6" /></td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-9 w-9 rounded-sm shrink-0" />
                          <Skeleton className="h-4 w-36" />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 hidden md:table-cell"><Skeleton className="h-4 w-20" /></td>
                      <td className="px-5 py-3.5 hidden xl:table-cell"><Skeleton className="h-4 w-24" /></td>
                      <td className="px-5 py-3.5 hidden xl:table-cell"><Skeleton className="h-4 w-16" /></td>
                      <td className="px-5 py-3.5 hidden 2xl:table-cell"><Skeleton className="h-4 w-28" /></td>
                      <td className="px-5 py-3.5 text-right"><Skeleton className="h-4 w-14 ml-auto" /></td>
                      <td className="px-5 py-3.5 text-right"><Skeleton className="h-4 w-10 ml-auto" /></td>
                      <td className="px-5 py-3.5 text-right"><Skeleton className="h-8 w-8 ml-auto" /></td>
                    </tr>
                  ))
                : productItems.map((product) => (
                    <tr
                      key={product.id}
                      className="group hover:bg-secondary/20 transition-colors"
                      data-testid={`product-row-${product.id}`}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                        {product.id}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 rounded-sm overflow-hidden bg-secondary/30">
                            <img src={product.image} alt={product.name} className="h-full w-full object-cover" />
                          </div>
                          <div className="min-w-0">
                            <span className="font-medium text-sm truncate block max-w-[180px]" data-testid={`text-admin-product-name-${product.id}`}>{product.name}</span>
                            <span className="text-[length:var(--type-11)] text-muted-foreground font-mono">{t("admin.productWarranty", { warranty: product.warranty })}</span>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5 hidden md:table-cell">
                        <span className="px-2 py-0.5 rounded-full bg-secondary/60 text-xs font-medium text-muted-foreground">
                          {product.category}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 hidden xl:table-cell text-sm text-muted-foreground truncate max-w-[140px]" data-testid={`text-admin-material-${product.id}`}>
                        {product.material}
                      </td>
                      <td className="px-5 py-3.5 hidden xl:table-cell text-sm text-muted-foreground" data-testid={`text-admin-origin-${product.id}`}>
                        {product.origin}
                      </td>
                      <td className="px-5 py-3.5 hidden 2xl:table-cell" data-testid={`text-admin-colors-${product.id}`}>
                        {product.colors && product.colors.length > 0 ? (
                          <span className="text-xs text-muted-foreground">{product.colors.slice(0, 2).join(", ")}{product.colors.length > 2 ? ` +${product.colors.length - 2}` : ""}</span>
                        ) : (
                          <span className="text-xs text-muted-foreground/40">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-sm">
                        {formatMoney(product.price, product.currency)}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end">
                          <StockEditor
                            product={product}
                            onSave={(id, stock) => updateProduct.mutate({ id, stock })}
                            isPending={updateProduct.isPending}
                          />
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("admin.editNamedProduct", { name: product.name })}
                          data-testid={`button-edit-product-${product.id}`}
                          onClick={() => setProductToEdit(product)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={t("admin.deleteNamedProduct", { name: product.name })}
                          data-testid={`button-delete-product-${product.id}`}
                          onClick={() => setProductToDelete(product)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>

          {!isLoading && productItems.length === 0 && (
            <div className="py-16 text-center text-muted-foreground text-sm">
              {t("admin.noProductsMatch")}
            </div>
          )}
        </div>
      </motion.div>
      {hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            onClick={() => fetchNextPage()}
            disabled={isFetchingNextPage}
            data-testid="button-load-more-admin-products"
          >
            {isFetchingNextPage ? t("admin.loading") : t("admin.loadMoreProducts")}
          </Button>
        </div>
      )}
      <AlertDialog
        open={productToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !archiveProduct.isPending) setProductToDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("admin.deleteProductConfirm")}</AlertDialogTitle>
            <AlertDialogDescription>
              {productToDelete
                ? t("admin.deleteProductDescription", { name: productToDelete.name })
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiveProduct.isPending}>{t("common.cancel")}</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={!productToDelete || archiveProduct.isPending}
              aria-busy={archiveProduct.isPending}
              onClick={() => {
                if (!productToDelete) return;
                archiveProduct.mutate(productToDelete.id, {
                  onSuccess: () => setProductToDelete(null),
                });
              }}
            >
              {archiveProduct.isPending ? t("admin.deleting") : t("admin.deleteProduct")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
