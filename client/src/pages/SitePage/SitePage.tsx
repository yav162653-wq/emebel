import { useEffect } from "react";
import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { Footer } from "@/shared/components/Footer";
import { StoreBrandName } from "@/shared/components/StoreBrandName";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { usePageTitle } from "@/hooks/use-page-title";
import { usePublishedSitePage } from "@/modules/site-content/application/use-site-content";

type Locale = "uz" | "ru" | "en";

function getLocale(language: string): Locale {
  const short = language.split("-")[0];
  return short === "ru" || short === "en" ? short : "uz";
}

export default function SitePage() {
  const [, params] = useRoute("/page/:slug");
  const { i18n, t } = useTranslation();
  const locale = getLocale(i18n.resolvedLanguage ?? i18n.language);
  const slug = params?.slug ?? "";
  const page = usePublishedSitePage(slug, locale);
  usePageTitle(page.data?.seoTitle || page.data?.title);

  useEffect(() => {
    const description = page.data?.seoDescription;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !meta;
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "description";
      document.head.append(meta);
    }
    const previousContent = meta.content;
    if (description) meta.content = description;
    else meta.removeAttribute("content");
    return () => {
      if (created) meta?.remove();
      else if (previousContent) meta.content = previousContent;
      else meta?.removeAttribute("content");
    };
  }, [page.data?.seoDescription]);

  if (page.isLoading) return <p role="status" className="container py-12">{t("common.loading")}</p>;
  if (page.isError || !page.data) return <QueryErrorState onRetry={() => void page.refetch()} />;

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="container flex min-h-16 items-center justify-between gap-4">
          <a href="/" className="inline-flex min-h-11 items-center font-display text-xl font-bold tracking-tighter"><StoreBrandName /></a>
          <a href="/shop" className="inline-flex min-h-11 items-center text-sm text-muted-foreground hover:text-foreground">
            {t("common.shop")}
          </a>
        </div>
      </header>
      <main className="container mx-auto max-w-4xl py-10 md:py-16">
        <article className="space-y-6">
          {page.data.imageUrl && (
            <img
              src={page.data.imageUrl}
              alt=""
              className="max-h-[32rem] w-full rounded-md object-cover"
            />
          )}
          <h1 className="font-display text-3xl font-medium md:text-5xl">{page.data.title}</h1>
          <div className="whitespace-pre-wrap break-words leading-relaxed text-foreground/90">
            {page.data.content}
          </div>
        </article>
      </main>
      <Footer />
    </div>
  );
}
