import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";

type NotConfiguredField = "contact" | "social" | "page";

const SETTINGS_PATH: Record<NotConfiguredField, string> = {
  contact: "/admin/settings/contact",
  social: "/admin/settings/footer",
  page: "/admin/settings/pages",
};

export function NotConfiguredWarning({ field }: { field: NotConfiguredField }) {
  const { t } = useTranslation();
  const { user } = useAuth();

  if (!user?.permissions.includes("store.settings.manage")) return null;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
      data-testid={`not-configured-${field}`}
    >
      <span>{t(`siteSettingsAdmin.notConfigured.${field}`)}</span>
      <Link
        href={SETTINGS_PATH[field]}
        className="inline-flex min-h-11 items-center font-medium text-accent underline-offset-4 hover:underline"
      >
        {t("siteSettingsAdmin.configure")}
      </Link>
    </div>
  );
}
