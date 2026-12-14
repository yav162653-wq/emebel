import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@/components/ui/skeleton";
import { PremiumButton } from "@/shared/components/PremiumButton";
import { api } from "@shared/routes";
import { fetchFurnitureCollection } from "@/api/products";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { formatMoney } from "@shared/currency";

export function FeaturedProductsSection() {
  const { t } = useTranslation();
  const {
    data: products,
    isLoading: productsLoading,
    isError: productsError,
    refetch,
  } = useQuery({
    queryKey: [api.products.list.path, { limit: 4 }],
    queryFn: () => fetchFurnitureCollection({ limit: 4 }),
  });
  const featuredProducts = products?.items ?? [];

  return (
    <section className="py-28 bg-background">
      <div className="max-w-7xl mx-auto px-[var(--container-padding-x)]">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.7 }}
          >
            <p className="text-xs font-mono uppercase tracking-[0.25em] text-accent mb-3">{t("landing.collectionsLabel")}</p>
            <h2 className="font-display text-5xl md:text-6xl font-medium tracking-tight">{t("landing.featuredTitle")}</h2>
          </motion.div>
          <motion.div
            initial={{ opacity: 0, x: 20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.6, delay: 0.2 }}
          >
            <Link href="/register" className="inline-flex min-h-11 min-w-11 items-center">
              <PremiumButton variant="outline" data-testid="button-view-all">
                {t("landing.viewAll")} <ArrowRight className="ml-2 h-4 w-4" />
              </PremiumButton>
            </Link>
          </motion.div>
        </div>

        <div className="product-grid grid grid-cols-2 gap-6 md:gap-8 lg:grid-cols-4">
          {productsLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="space-y-3">
                  <Skeleton className="aspect-[3/4] w-full rounded-sm" />
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              ))
            : productsError ? (
              <QueryErrorState onRetry={refetch} className="col-span-full min-h-32" />
            ) : featuredProducts.map((item, i) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 40 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-50px" }}
                  transition={{ delay: i * 0.12, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                  className="group cursor-pointer"
                >
                  <Link href="/register" className="block w-full">
                    <div className="product-card__image relative aspect-[3/4] overflow-hidden rounded-sm bg-secondary/20 mb-4">
                      {item.image && (
                        <img
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover group-hover:scale-[1.06] transition-transform duration-700 ease-out"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-500" />
                      <div className="absolute top-3 left-3">
                        <span className="inline-flex items-center rounded-full bg-background/90 backdrop-blur-sm px-2.5 py-0.5 text-[length:var(--type-10)] font-bold uppercase tracking-wider">
                          {[
                            t("landing.tagBestSeller"),
                            t("landing.tagLimited"),
                            t("landing.tagNew"),
                            t("landing.tagEditorsPick"),
                          ][i % 4]}
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-between items-start gap-2">
                      <div className="min-w-0">
                        <h3 className="product-card__title line-clamp-2 break-words overflow-hidden text-ellipsis font-display text-base font-medium group-hover:text-accent transition-colors">{item.name}</h3>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.category}</p>
                      </div>
                      <span className="font-mono text-sm font-bold shrink-0 whitespace-nowrap">
                        {formatMoney(item.price, item.currency)}
                      </span>
                    </div>
                  </Link>
                </motion.div>
              ))
          }
        </div>
      </div>
    </section>
  );
}
