import { useTranslation } from "react-i18next";
import { usePublicStoreSettings } from "@/modules/store-settings/application/use-store-settings";

export function StoreBrandName() {
  const { t } = useTranslation();
  const { data } = usePublicStoreSettings();
  const storeName = data?.storeName?.trim();

  return storeName || t("brand.name");
}
