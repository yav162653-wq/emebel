import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { SitePageResponse, SitePageUpsert } from "@shared/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { NotConfiguredWarning } from "@/shared/components/NotConfiguredWarning";
import { useAdminSitePages, useDeleteAdminSitePage, useSaveAdminSitePage } from "../application/use-site-content";

type Locale = "uz" | "ru" | "en";
const LOCALES: Locale[] = ["uz", "ru", "en"];

function emptyPage(): SitePageUpsert {
  const translation = {
    title: "",
    content: "",
    imageUrl: "",
    seoTitle: "",
    seoDescription: "",
  };
  return {
    slug: "",
    published: false,
    translations: {
      uz: { ...translation },
      ru: { ...translation },
      en: { ...translation },
    },
  };
}

function toDraft(page: SitePageResponse): SitePageUpsert {
  return {
    slug: page.slug,
    published: Boolean(page.publishedAt),
    translations: page.translations,
  };
}

export function SitePagesEditor() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const pagesQuery = useAdminSitePages();
  const savePage = useSaveAdminSitePage();
  const deletePage = useDeleteAdminSitePage();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [locale, setLocale] = useState<Locale>("uz");
  const [draft, setDraft] = useState<SitePageUpsert>(emptyPage);

  useEffect(() => {
    const selected = pagesQuery.data?.find((page) => page.id === selectedId);
    if (selected) setDraft(toDraft(selected));
  }, [pagesQuery.data, selectedId]);

  function startNewPage() {
    setSelectedId(null);
    setDraft(emptyPage());
  }

  function updateTranslation(field: keyof SitePageUpsert["translations"]["uz"], value: string) {
    setDraft((current) => ({
      ...current,
      translations: {
        ...current.translations,
        [locale]: { ...current.translations[locale], [field]: value },
      },
    }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    savePage.mutate({ id: selectedId ?? undefined, input: draft }, {
      onSuccess: (saved) => {
        setSelectedId(saved.id);
        toast({ title: t("siteContent.pageSaved") });
      },
    });
  }

  function removeSelected() {
    if (selectedId === null) return;
    if (!window.confirm(t("siteContent.confirmDeletePage"))) return;
    deletePage.mutate(selectedId, {
      onSuccess: () => {
        startNewPage();
        toast({ title: t("siteContent.pageDeleted") });
      },
    });
  }

  const translation = draft.translations[locale];

  return (
    <section className="space-y-5 rounded-md border border-border bg-card p-5" aria-labelledby="site-pages-title">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="site-pages-title" className="font-display text-xl">{t("siteContent.pagesTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("siteContent.pagesDescription")}</p>
        </div>
        <Button type="button" variant="outline" onClick={startNewPage}>{t("siteContent.newPage")}</Button>
      </header>

      {pagesQuery.isLoading && <p role="status">{t("common.loading")}</p>}
      {pagesQuery.isError && <QueryErrorState onRetry={() => void pagesQuery.refetch()} />}
      {!pagesQuery.isLoading && !pagesQuery.isError && pagesQuery.data?.length === 0 && (
        <NotConfiguredWarning field="page" />
      )}
      {pagesQuery.data && pagesQuery.data.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {pagesQuery.data.map((page) => (
            <Button
              key={page.id}
              type="button"
              size="sm"
              variant={page.id === selectedId ? "default" : "outline"}
              className="min-h-11"
              onClick={() => setSelectedId(page.id)}
            >
              {t("siteContent.pageUrl", { slug: page.slug })} · {page.publishedAt ? t("siteContent.published") : t("siteContent.draft")}
            </Button>
          ))}
        </div>
      )}

      <form className="space-y-4" onSubmit={submit}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="space-y-2">
            <Label htmlFor="site-page-slug">{t("siteContent.slug")}</Label>
            <Input
              id="site-page-slug"
              value={draft.slug}
              onChange={(event) => setDraft({ ...draft, slug: event.target.value })}
              maxLength={96}
              required
              pattern="[a-zA-Z0-9]+(-[a-zA-Z0-9]+)*"
            />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.published}
              onChange={(event) => setDraft({ ...draft, published: event.target.checked })}
            />
            {t("siteContent.publish")}
          </label>
        </div>

        <div className="space-y-2">
          <Label htmlFor="site-page-locale">{t("siteContent.language")}</Label>
          <select
            id="site-page-locale"
            value={locale}
            onChange={(event) => setLocale(event.target.value as Locale)}
            className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:max-w-xs"
          >
            {LOCALES.map((value) => <option key={value} value={value}>{t(`siteContent.locales.${value}`)}</option>)}
          </select>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="site-page-title">{t("siteContent.title")}</Label>
            <Input
              id="site-page-title"
              value={translation.title}
              onChange={(event) => updateTranslation("title", event.target.value)}
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="site-page-image">{t("siteContent.imageUrl")}</Label>
            <Input
              id="site-page-image"
              type="url"
              value={translation.imageUrl}
              onChange={(event) => updateTranslation("imageUrl", event.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="site-page-content">{t("siteContent.content")}</Label>
          <Textarea
            id="site-page-content"
            value={translation.content}
            onChange={(event) => updateTranslation("content", event.target.value)}
            maxLength={10000}
            rows={8}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="site-page-seo-title">{t("siteContent.seoTitle")}</Label>
            <Input
              id="site-page-seo-title"
              value={translation.seoTitle}
              onChange={(event) => updateTranslation("seoTitle", event.target.value)}
              maxLength={200}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="site-page-seo-description">{t("siteContent.seoDescription")}</Label>
            <Input
              id="site-page-seo-description"
              value={translation.seoDescription}
              onChange={(event) => updateTranslation("seoDescription", event.target.value)}
              maxLength={300}
            />
          </div>
        </div>

        {savePage.isError && <p role="alert" className="text-sm text-destructive">{t("siteContent.saveError")}</p>}
        {deletePage.isError && <p role="alert" className="text-sm text-destructive">{t("siteContent.deleteError")}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={savePage.isPending}>
            {savePage.isPending ? t("common.loading") : t("common.save")}
          </Button>
          {selectedId !== null && (
            <Button
              type="button"
              variant="destructive"
              disabled={deletePage.isPending}
              onClick={removeSelected}
            >
              {t("common.delete")}
            </Button>
          )}
        </div>
      </form>

      <section
        className="space-y-3 rounded-md border border-border p-5"
        aria-label={t("siteSettingsAdmin.preview")}
        data-testid="site-page-preview"
      >
        <h3 className="font-display text-xl">{t("siteSettingsAdmin.preview")}</h3>
        <h4 className="font-display text-2xl">
          {translation.title || t("siteSettingsAdmin.notConfigured.page")}
        </h4>
        {translation.content && (
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
            {translation.content}
          </p>
        )}
      </section>
    </section>
  );
}
