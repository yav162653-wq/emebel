import { useTranslation } from "react-i18next";
import { usePublicStoreSettings } from "../application/use-store-settings";
import { QueryErrorState } from "@/shared/components/QueryErrorState";

export function StorefrontStoreInfo() {
  const { t } = useTranslation();
  const settingsQuery = usePublicStoreSettings();

  if (settingsQuery.isLoading) return null;
  if (settingsQuery.isError) {
    return <QueryErrorState onRetry={() => void settingsQuery.refetch()} />;
  }

  const settings = settingsQuery.data;
  if (!settings || !Object.values(settings).some(Boolean)) return null;

  return (
    <section className="rounded-sm border border-border bg-card p-5" aria-labelledby="storefront-store-info">
      <h2 id="storefront-store-info" className="font-semibold">
        {settings.storeName ?? t("storeSetup.storeDetails")}
      </h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {settings.contactPhone && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.phone")}</dt>
            <dd className="break-words">{settings.contactPhone}</dd>
          </div>
        )}
        {settings.contactEmail && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.email")}</dt>
            <dd className="break-words">{settings.contactEmail}</dd>
          </div>
        )}
        {settings.businessAddress && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.address")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.businessAddress}</dd>
          </div>
        )}
        {settings.deliveryInstructions && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.deliveryInstructions")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.deliveryInstructions}</dd>
          </div>
        )}
        {settings.paymentInstructions && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.paymentInstructions")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.paymentInstructions}</dd>
          </div>
        )}
      </dl>
      <p className="mt-4 text-xs text-muted-foreground">{t("storeSetup.shopifyCheckoutNotice")}</p>
    </section>
  );
}
