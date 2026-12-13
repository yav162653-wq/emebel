import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSiteSettings } from "@/modules/store-settings/application/use-store-settings";

export function usePageTitle(title?: string) {
  const { t } = useTranslation();
  const { data: settings } = useSiteSettings();
  const brand = settings?.source === "fallback"
    ? ""
    : settings?.brand.name || t("brand.name");
  const pageTitle = [title, brand].filter(Boolean).join(" — ");

  useEffect(() => {
    document.title = pageTitle;
    return () => {
      document.title = pageTitle;
    };
  }, [pageTitle]);
}
