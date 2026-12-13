import { useEffect, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { siteSettingsAdminUpdateSchema } from "@shared/routes";
import type {
  FooterConfig,
  SiteSettingsLocale,
  SiteSettingsStoredData,
} from "@shared/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { SitePagesEditor } from "@/modules/site-content/ui/SitePagesEditor";
import {
  useAdminSiteSettings,
  useSaveAdminSiteSettings,
} from "../application/use-admin-site-settings";

export type SiteSettingsSection = "brand" | "contact" | "footer" | "pages" | "theme";

type SettingsScope = "base" | SiteSettingsLocale;
type ValidationIssue = { path: PropertyKey[]; message: string };

const SECTIONS: SiteSettingsSection[] = ["brand", "contact", "footer", "pages", "theme"];
const LOCALES: SiteSettingsLocale[] = ["uz", "ru", "en"];
const EMPTY_FOOTER: FooterConfig = {
  sections: { links: false, contact: false, social: false },
  socialLinks: { instagram: "", telegram: "", facebook: "" },
};

function emptySettings(): SiteSettingsStoredData {
  return {
    brand: { name: null, logoUrl: null },
    contact: {
      phone: null,
      email: null,
      address: null,
      deliveryInstructions: null,
      paymentInstructions: null,
    },
    footer: null,
    theme: {
      primaryColor: null,
      accentColor: null,
      backgroundColor: null,
      textColor: null,
    },
    localeOverrides: {},
  };
}

function localizedBrand(settings: SiteSettingsStoredData, scope: SettingsScope) {
  const override = scope === "base" ? undefined : settings.localeOverrides[scope]?.brand;
  return {
    name: override?.name ?? settings.brand.name ?? null,
    logoUrl: override?.logoUrl ?? settings.brand.logoUrl ?? null,
  };
}

function localizedContact(settings: SiteSettingsStoredData, scope: SettingsScope) {
  const override = scope === "base" ? undefined : settings.localeOverrides[scope]?.contact;
  return {
    phone: override?.phone ?? settings.contact.phone ?? null,
    email: override?.email ?? settings.contact.email ?? null,
    address: override?.address ?? settings.contact.address ?? null,
    deliveryInstructions:
      override?.deliveryInstructions ?? settings.contact.deliveryInstructions ?? null,
    paymentInstructions:
      override?.paymentInstructions ?? settings.contact.paymentInstructions ?? null,
  };
}

function localizedTheme(settings: SiteSettingsStoredData, scope: SettingsScope) {
  const override = scope === "base" ? undefined : settings.localeOverrides[scope]?.theme;
  return {
    primaryColor: override?.primaryColor ?? settings.theme.primaryColor ?? null,
    accentColor: override?.accentColor ?? settings.theme.accentColor ?? null,
    backgroundColor: override?.backgroundColor ?? settings.theme.backgroundColor ?? null,
    textColor: override?.textColor ?? settings.theme.textColor ?? null,
  };
}

function localizedFooter(settings: SiteSettingsStoredData, scope: SettingsScope): FooterConfig {
  const base = settings.footer ?? EMPTY_FOOTER;
  if (scope === "base") return base;
  const override = settings.localeOverrides[scope]?.footer;
  return {
    sections: {
      links: override?.sections?.links ?? base.sections.links,
      contact: override?.sections?.contact ?? base.sections.contact,
      social: override?.sections?.social ?? base.sections.social,
    },
    socialLinks: {
      instagram: override?.socialLinks?.instagram ?? base.socialLinks.instagram,
      telegram: override?.socialLinks?.telegram ?? base.socialLinks.telegram,
      facebook: override?.socialLinks?.facebook ?? base.socialLinks.facebook,
    },
  };
}

function FieldError({
  issues,
  field,
}: {
  issues: ValidationIssue[];
  field: string;
}) {
  const issue = issues.find((item) => item.path[item.path.length - 1] === field);
  return issue ? <p role="alert" className="text-sm text-destructive">{issue.message}</p> : null;
}

function SettingsPreview({
  settings,
  scope,
}: {
  settings: SiteSettingsStoredData;
  scope: SettingsScope;
}) {
  const { t } = useTranslation();
  const brand = localizedBrand(settings, scope);
  const contact = localizedContact(settings, scope);
  const theme = localizedTheme(settings, scope);
  const footer = localizedFooter(settings, scope);

  return (
    <aside
      className="space-y-4 rounded-md border border-border p-5"
      aria-label={t("siteSettingsAdmin.preview")}
      data-testid="site-settings-preview"
      style={{
        backgroundColor: theme.backgroundColor ?? undefined,
        color: theme.textColor ?? undefined,
      }}
    >
      <h2 className="font-display text-xl">{t("siteSettingsAdmin.preview")}</h2>
      <div className="min-h-12 flex items-center gap-3">
        {brand.logoUrl && (
          <img
            src={brand.logoUrl}
            alt=""
            className="max-h-12 max-w-36 object-contain"
          />
        )}
        <span className="font-display text-2xl font-medium">
          {brand.name || t("siteSettingsAdmin.brandFallback")}
        </span>
      </div>
      <div
        className="flex flex-wrap gap-2"
        style={{ color: theme.primaryColor ?? undefined }}
      >
        {footer.sections.contact && (
          <span>{contact.phone || contact.email || t("siteSettingsAdmin.notConfigured.contact")}</span>
        )}
        {footer.sections.social && (
          <span>
            {Object.values(footer.socialLinks).some(Boolean)
              ? t("siteSettingsAdmin.previewSocial")
              : t("siteSettingsAdmin.notConfigured.social")}
          </span>
        )}
      </div>
      <div
        className="h-2 rounded"
        style={{ backgroundColor: theme.accentColor ?? "currentColor" }}
      />
    </aside>
  );
}

export function AdminSiteSettingsTab({
  section,
}: {
  section: SiteSettingsSection;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const settingsQuery = useAdminSiteSettings();
  const saveSettings = useSaveAdminSiteSettings();
  const [scope, setScope] = useState<SettingsScope>("base");
  const [draft, setDraft] = useState<SiteSettingsStoredData>(emptySettings);
  const [issues, setIssues] = useState<ValidationIssue[]>([]);

  useEffect(() => {
    if (settingsQuery.data) setDraft(settingsQuery.data.settings);
  }, [settingsQuery.data]);

  const isDirty = !!settingsQuery.data
    && JSON.stringify(draft) !== JSON.stringify(settingsQuery.data.settings);
  const brand = localizedBrand(draft, scope);
  const contact = localizedContact(draft, scope);
  const theme = localizedTheme(draft, scope);
  const footer = localizedFooter(draft, scope);

  function updateBrand(field: "name" | "logoUrl", value: string | null) {
    setDraft((current) => scope === "base"
      ? { ...current, brand: { ...current.brand, [field]: value } }
      : {
          ...current,
          localeOverrides: {
            ...current.localeOverrides,
            [scope]: {
              ...current.localeOverrides[scope],
              brand: { ...current.localeOverrides[scope]?.brand, [field]: value },
            },
          },
        });
  }

  function updateContact(
    field: "phone" | "email" | "address" | "deliveryInstructions" | "paymentInstructions",
    value: string | null,
  ) {
    setDraft((current) => scope === "base"
      ? { ...current, contact: { ...current.contact, [field]: value } }
      : {
          ...current,
          localeOverrides: {
            ...current.localeOverrides,
            [scope]: {
              ...current.localeOverrides[scope],
              contact: { ...current.localeOverrides[scope]?.contact, [field]: value },
            },
          },
        });
  }

  function updateTheme(
    field: "primaryColor" | "accentColor" | "backgroundColor" | "textColor",
    value: string | null,
  ) {
    setDraft((current) => scope === "base"
      ? { ...current, theme: { ...current.theme, [field]: value } }
      : {
          ...current,
          localeOverrides: {
            ...current.localeOverrides,
            [scope]: {
              ...current.localeOverrides[scope],
              theme: { ...current.localeOverrides[scope]?.theme, [field]: value },
            },
          },
        });
  }

  function updateFooter(nextFooter: FooterConfig) {
    setDraft((current) => scope === "base"
      ? { ...current, footer: nextFooter }
      : {
          ...current,
          localeOverrides: {
            ...current.localeOverrides,
            [scope]: {
              ...current.localeOverrides[scope],
              footer: nextFooter,
            },
          },
        });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = siteSettingsAdminUpdateSchema.safeParse(draft);
    if (!parsed.success) {
      setIssues(parsed.error.issues);
      return;
    }

    setIssues([]);
    saveSettings.mutate(parsed.data, {
      onSuccess: (saved) => {
        setDraft(saved.settings);
        toast({ title: t("siteSettingsAdmin.saved") });
      },
    });
  }

  function cancel() {
    if (settingsQuery.data) setDraft(settingsQuery.data.settings);
    setIssues([]);
  }

  if (settingsQuery.isLoading) return <p role="status">{t("common.loading")}</p>;
  if (settingsQuery.isError || !settingsQuery.data) {
    return <QueryErrorState onRetry={() => void settingsQuery.refetch()} />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-mono uppercase tracking-widest text-accent">
          {t("siteSettingsAdmin.title")}
        </p>
        <h1 className="font-display text-3xl font-medium">
          {t(`siteSettingsAdmin.sections.${section}`)}
        </h1>
        <p className="text-sm text-muted-foreground">{t("siteSettingsAdmin.description")}</p>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label={t("siteSettingsAdmin.title")}>
        {SECTIONS.map((item) => (
          <Link
            key={item}
            href={`/admin/settings/${item}`}
            aria-current={section === item ? "page" : undefined}
            className={`min-h-11 rounded-sm border px-3 py-2 text-sm ${
              section === item ? "border-accent bg-accent/10 text-accent" : "border-border"
            }`}
          >
            {t(`siteSettingsAdmin.sections.${item}`)}
          </Link>
        ))}
      </nav>

      {section === "pages" ? (
        <SitePagesEditor />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Label htmlFor="site-settings-locale">{t("siteSettingsAdmin.editingLocale")}</Label>
            <select
              id="site-settings-locale"
              value={scope}
              onChange={(event) => setScope(event.target.value as SettingsScope)}
              className="min-h-11 rounded-md border border-input bg-background px-3 py-2 text-sm"
              data-testid="site-settings-locale"
            >
              <option value="base">
                {t("siteSettingsAdmin.baseLocale", {
                  locale: t(`siteSettingsAdmin.locales.${settingsQuery.data.baseLocale}`),
                })}
              </option>
              {LOCALES.map((locale) => (
                <option key={locale} value={locale}>
                  {t(`siteSettingsAdmin.locales.${locale}`)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
            <form
              className="space-y-5 rounded-md border border-border bg-card p-5"
              onSubmit={save}
              noValidate
              data-testid="site-settings-form"
            >
              {section === "brand" && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="site-brand-name">{t("siteSettingsAdmin.fields.brandName")}</Label>
                    <Input
                      id="site-brand-name"
                      value={brand.name ?? ""}
                      onChange={(event) => updateBrand("name", event.target.value || null)}
                      maxLength={120}
                    />
                    <FieldError issues={issues} field="name" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="site-brand-logo">{t("siteSettingsAdmin.fields.logoUrl")}</Label>
                    <Input
                      id="site-brand-logo"
                      type="url"
                      value={brand.logoUrl ?? ""}
                      onChange={(event) => updateBrand("logoUrl", event.target.value || null)}
                    />
                    <FieldError issues={issues} field="logoUrl" />
                  </div>
                </>
              )}

              {section === "contact" && (
                <>
                  {([
                    ["phone", "tel", 40],
                    ["email", "email", 254],
                    ["address", "text", 300],
                    ["deliveryInstructions", "text", 1000],
                    ["paymentInstructions", "text", 1000],
                  ] as const).map(([field, inputType, maxLength]) => (
                    <div className="space-y-2" key={field}>
                      <Label htmlFor={`site-contact-${field}`}>
                        {t(`siteSettingsAdmin.fields.${field}`)}
                      </Label>
                      <Input
                        id={`site-contact-${field}`}
                        type={inputType}
                        value={contact[field] ?? ""}
                        onChange={(event) => updateContact(field, event.target.value || null)}
                        maxLength={maxLength}
                      />
                      <FieldError issues={issues} field={field} />
                    </div>
                  ))}
                </>
              )}

              {section === "footer" && (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {(["links", "contact", "social"] as const).map((field) => (
                      <label key={field} className="flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={footer.sections[field]}
                          onChange={(event) => updateFooter({
                            ...footer,
                            sections: { ...footer.sections, [field]: event.target.checked },
                          })}
                        />
                        {t(`siteSettingsAdmin.footerSections.${field}`)}
                      </label>
                    ))}
                  </div>
                  <div className="space-y-4">
                    {(["instagram", "telegram", "facebook"] as const).map((field) => (
                      <div className="space-y-2" key={field}>
                        <Label htmlFor={`site-footer-${field}`}>
                          {t(`siteSettingsAdmin.fields.${field}`)}
                        </Label>
                        <Input
                          id={`site-footer-${field}`}
                          type="url"
                          value={footer.socialLinks[field]}
                          onChange={(event) => updateFooter({
                            ...footer,
                            socialLinks: {
                              ...footer.socialLinks,
                              [field]: event.target.value,
                            },
                          })}
                        />
                        <FieldError issues={issues} field={field} />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {section === "theme" && (
                <>
                  {([
                    ["primaryColor", theme.primaryColor],
                    ["accentColor", theme.accentColor],
                    ["backgroundColor", theme.backgroundColor],
                    ["textColor", theme.textColor],
                  ] as const).map(([field, value]) => (
                    <div className="space-y-2" key={field}>
                      <Label htmlFor={`site-theme-${field}`}>
                        {t(`siteSettingsAdmin.fields.${field}`)}
                      </Label>
                      <Input
                        id={`site-theme-${field}`}
                        value={value ?? ""}
                        placeholder="#112233"
                        maxLength={9}
                        onChange={(event) => updateTheme(field, event.target.value || null)}
                      />
                      <FieldError issues={issues} field={field} />
                    </div>
                  ))}
                </>
              )}

              {issues.length > 0 && (
                <p className="text-sm text-destructive" role="status">
                  {t("siteSettingsAdmin.validationSummary")}
                </p>
              )}
              {saveSettings.isError && (
                <p role="alert" className="text-sm text-destructive">
                  {t("siteSettingsAdmin.saveError")}
                </p>
              )}
              <div className="flex flex-wrap gap-3">
                <Button type="submit" disabled={!isDirty || saveSettings.isPending}>
                  {saveSettings.isPending ? t("common.loading") : t("common.save")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isDirty || saveSettings.isPending}
                  onClick={cancel}
                >
                  {t("common.cancel")}
                </Button>
                {!isDirty && <span className="self-center text-sm text-muted-foreground">{t("siteSettingsAdmin.noChanges")}</span>}
              </div>
            </form>

            <SettingsPreview settings={draft} scope={scope} />
          </div>
        </>
      )}
    </div>
  );
}
