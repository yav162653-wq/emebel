import { useRoute } from "wouter";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import AdminDashboard from "./AdminDashboard";
import type { SiteSettingsSection } from "@/modules/store-settings/ui/AdminSiteSettingsTab";

const SECTIONS: SiteSettingsSection[] = ["brand", "contact", "footer", "pages", "theme"];

function isSiteSettingsSection(value: string | undefined): value is SiteSettingsSection {
  return SECTIONS.some((section) => section === value);
}

export default function SiteSettingsRoute() {
  const [, params] = useRoute("/admin/settings/:section");
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const section = params?.section;

  if (!isSiteSettingsSection(section)) {
    return (
      <div className="container py-12">
        <h1 className="font-display text-3xl font-medium">{t("common.pageNotFound")}</h1>
      </div>
    );
  }

  if (isLoading) {
    return <p role="status" className="container py-12">{t("common.loading")}</p>;
  }

  if (!user?.permissions.includes("store.settings.manage")) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="text-center space-y-4">
          <h1 className="font-display text-3xl font-medium">{t("common.accessDenied")}</h1>
          <p className="text-muted-foreground">{t("common.noPermission")}</p>
        </div>
      </div>
    );
  }

  return (
    <AdminDashboard
      initialTab="siteSettings"
      initialSiteSettingsSection={section}
    />
  );
}
