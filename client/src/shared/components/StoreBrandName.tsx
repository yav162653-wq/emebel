import { useTranslation } from "react-i18next";
import { useSiteSettings } from "@/modules/store-settings/application/use-store-settings";

export function StoreBrandName() {
  const { t } = useTranslation();
  const { data } = useSiteSettings();
  if (data?.source === "fallback") return null;

  const storeName = data?.brand.name?.trim();

  return storeName || t("brand.name");
}
