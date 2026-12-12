import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { usePublicStoreSettings } from "@/modules/store-settings/application/use-store-settings";

export function usePageTitle(title?: string) {
  const { t } = useTranslation();
  const { data: settings } = usePublicStoreSettings();
  const brand = settings?.storeName || t("brand.name");

  useEffect(() => {
    document.title = title ? `${title} — ${brand}` : brand;
    return () => {
      document.title = brand;
    };
  }, [brand, title]);
}
