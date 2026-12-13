import { useTranslation } from "react-i18next";
import { useSiteSettings } from "../application/use-store-settings";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { NotConfiguredWarning } from "@/shared/components/NotConfiguredWarning";

export function StorefrontStoreInfo() {
  const { t } = useTranslation();
  const settingsQuery = useSiteSettings();

  if (settingsQuery.isLoading) return null;
  if (settingsQuery.isError) {
    return <QueryErrorState onRetry={() => void settingsQuery.refetch()} />;
  }

  const settings = settingsQuery.data;
  const hasContact = Boolean(
    settings?.contact.phone
    || settings?.contact.email
    || settings?.contact.address
    || settings?.contact.deliveryInstructions
    || settings?.contact.paymentInstructions,
  );
  const hasStoreInfo = Boolean(
    settings?.brand.name
    || settings?.contact.phone
    || settings?.contact.email
    || settings?.contact.address
    || settings?.contact.deliveryInstructions
    || settings?.contact.paymentInstructions,
  );
  if (!settings) return null;
  if (!hasContact) return <NotConfiguredWarning field="contact" />;
  if (!hasStoreInfo) return null;

  return (
    <section className="rounded-sm border border-border bg-card p-5" aria-labelledby="storefront-store-info">
      <h2 id="storefront-store-info" className="font-semibold">
        {settings.brand.name ?? t("storeSetup.storeDetails")}
      </h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {settings.contact.phone && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.phone")}</dt>
            <dd className="break-words">{settings.contact.phone}</dd>
          </div>
        )}
        {settings.contact.email && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.email")}</dt>
            <dd className="break-words">{settings.contact.email}</dd>
          </div>
        )}
        {settings.contact.address && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.address")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.contact.address}</dd>
          </div>
        )}
        {settings.contact.deliveryInstructions && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.deliveryInstructions")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.contact.deliveryInstructions}</dd>
          </div>
        )}
        {settings.contact.paymentInstructions && (
          <div>
            <dt className="text-xs text-muted-foreground">{t("storeSetup.paymentInstructions")}</dt>
            <dd className="break-words whitespace-pre-wrap">{settings.contact.paymentInstructions}</dd>
          </div>
        )}
      </dl>
      <p className="mt-4 text-xs text-muted-foreground">{t("storeSetup.shopifyCheckoutNotice")}</p>
    </section>
  );
}
