import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api, type StoreSettingsUpdate } from "@shared/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { fetchFurnitureCollection } from "@/api/products";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { CURRENCY_CATALOG, CURRENCY_CODES } from "@shared/currency";
import {
  useAdminStoreSettings,
  useCompleteAdminStoreSetup,
  useSaveAdminStoreSettings,
} from "../application/use-store-settings";

type SetupStep = 1 | 2 | 3;

const EMPTY_FORM: StoreSettingsUpdate = {
  baseCurrency: "UZS",
  storeName: "",
  contactPhone: "",
  contactEmail: "",
  businessAddress: "",
  deliveryInstructions: "",
  paymentInstructions: "",
};

export function StoreSetupWizard({ onOpenProducts }: { onOpenProducts: () => void }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const settingsQuery = useAdminStoreSettings();
  const saveSettings = useSaveAdminStoreSettings();
  const completeSetup = useCompleteAdminStoreSetup();
  const productsQuery = useQuery({
    queryKey: [api.products.list.path, { limit: 1 }],
    queryFn: () => fetchFurnitureCollection({ limit: 1 }),
  });
  const [values, setValues] = useState<StoreSettingsUpdate>(EMPTY_FORM);
  const [step, setStep] = useState<SetupStep>(1);
  const [validationError, setValidationError] = useState(false);

  useEffect(() => {
    const saved = settingsQuery.data;
    if (!saved) return;
    setValues({
      baseCurrency: saved.baseCurrency,
      storeName: saved.storeName ?? "",
      contactPhone: saved.contactPhone ?? "",
      contactEmail: saved.contactEmail ?? "",
      businessAddress: saved.businessAddress ?? "",
      deliveryInstructions: saved.deliveryInstructions ?? "",
      paymentInstructions: saved.paymentInstructions ?? "",
    });
  }, [settingsQuery.data]);

  function saveAndContinue(event: FormEvent<HTMLFormElement>, nextStep: SetupStep) {
    event.preventDefault();
    setValidationError(false);
    const parsed = api.admin.updateStoreSettings.input.safeParse(values);
    if (!parsed.success) {
      setValidationError(true);
      return;
    }

    saveSettings.mutate(parsed.data, {
      onSuccess: () => {
        setStep(nextStep);
        toast({ title: t("storeSetup.saved") });
      },
    });
  }

  function finishSetup() {
    completeSetup.mutate(undefined, {
      onSuccess: () => {
        setStep(3);
        toast({ title: t("storeSetup.completeTitle") });
      },
    });
  }

  if (settingsQuery.isLoading) {
    return <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>;
  }

  if (settingsQuery.isError) {
    return <QueryErrorState onRetry={() => void settingsQuery.refetch()} />;
  }
  if (!settingsQuery.data) {
    return <QueryErrorState onRetry={() => void settingsQuery.refetch()} />;
  }

  const isPending = saveSettings.isPending || completeSetup.isPending;
  const settings = settingsQuery.data;
  const hasProducts = settings.hasProducts || (productsQuery.data?.total ?? 0) > 0;
  const steps = [
    t("storeSetup.profileTitle"),
    t("storeSetup.fulfillmentTitle"),
    t("storeSetup.productTitle"),
  ];

  return (
    <section className="mx-auto max-w-3xl space-y-6" aria-labelledby="store-setup-title">
      <header className="space-y-2">
        <p className="text-xs font-mono uppercase tracking-widest text-accent">
          {t("storeSetup.eyebrow")}
        </p>
        <h1 id="store-setup-title" className="font-display text-3xl font-medium">
          {t("storeSetup.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("storeSetup.description")}</p>
      </header>

      {settings.setupCompletedAt && (
        <div role="status" className="rounded-md border border-green-600/30 bg-green-600/5 p-4 text-sm">
          {t("storeSetup.completeTitle")} {t("storeSetup.completeDescription")}
        </div>
      )}

      <ol className="grid gap-3 sm:grid-cols-3" aria-label={t("storeSetup.progressLabel")}>
        {steps.map((label, index) => {
          const number = (index + 1) as SetupStep;
          const isCurrent = number === step;
          const isComplete = number < step || (number === 3 && hasProducts);
          return (
            <li
              key={label}
              aria-current={isCurrent ? "step" : undefined}
              className={`rounded-md border p-3 text-sm ${
                isCurrent ? "border-primary bg-primary/5" : "border-border"
              }`}
            >
              <span className="mr-2 font-mono text-xs text-muted-foreground">
                {isComplete ? "✓" : number}
              </span>
              {label}
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <form
          className="space-y-5 rounded-md border border-border bg-card p-5"
          onSubmit={(event) => saveAndContinue(event, 2)}
        >
          <div>
            <h2 className="font-display text-xl">{t("storeSetup.profileTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("storeSetup.profileDescription")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-setup-name">{t("storeSetup.storeName")}</Label>
            <Input
              id="store-setup-name"
              value={values.storeName}
              maxLength={120}
              required
              onChange={(event) => setValues({ ...values, storeName: event.target.value })}
              autoComplete="organization"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-setup-currency">{t("storeSetup.currency")}</Label>
            <select
              id="store-setup-currency"
              value={values.baseCurrency}
              onChange={(event) => setValues({ ...values, baseCurrency: event.target.value })}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              {CURRENCY_CODES.map((code) => (
                <option key={code} value={code}>
                  {code} — {CURRENCY_CATALOG[code].name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="store-setup-phone">{t("storeSetup.phone")}</Label>
              <Input
                id="store-setup-phone"
                type="tel"
                value={values.contactPhone}
                maxLength={40}
                onChange={(event) => setValues({ ...values, contactPhone: event.target.value })}
                autoComplete="tel"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="store-setup-email">{t("storeSetup.email")}</Label>
              <Input
                id="store-setup-email"
                type="email"
                value={values.contactEmail}
                maxLength={254}
                onChange={(event) => setValues({ ...values, contactEmail: event.target.value })}
                autoComplete="email"
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-setup-address">{t("storeSetup.address")}</Label>
            <Textarea
              id="store-setup-address"
              value={values.businessAddress}
              maxLength={300}
              onChange={(event) => setValues({ ...values, businessAddress: event.target.value })}
              autoComplete="street-address"
            />
          </div>
          {validationError && (
            <p role="alert" className="text-sm text-destructive">{t("storeSetup.profileValidation")}</p>
          )}
          {saveSettings.isError && (
            <p role="alert" className="text-sm text-destructive">{t("storeSetup.saveError")}</p>
          )}
          <Button type="submit" disabled={isPending}>
            {isPending ? t("storeSetup.saving") : t("storeSetup.saveContinue")}
          </Button>
        </form>
      )}

      {step === 2 && (
        <form
          className="space-y-5 rounded-md border border-border bg-card p-5"
          onSubmit={(event) => saveAndContinue(event, 3)}
        >
          <div>
            <h2 className="font-display text-xl">{t("storeSetup.fulfillmentTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("storeSetup.fulfillmentDescription")}</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-setup-delivery">{t("storeSetup.deliveryInstructions")}</Label>
            <Textarea
              id="store-setup-delivery"
              value={values.deliveryInstructions}
              maxLength={1000}
              onChange={(event) => setValues({ ...values, deliveryInstructions: event.target.value })}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="store-setup-payment">{t("storeSetup.paymentInstructions")}</Label>
            <Textarea
              id="store-setup-payment"
              value={values.paymentInstructions}
              maxLength={1000}
              onChange={(event) => setValues({ ...values, paymentInstructions: event.target.value })}
            />
          </div>
          <p className="text-xs text-muted-foreground">{t("storeSetup.noSecrets")}</p>
          {validationError && (
            <p role="alert" className="text-sm text-destructive">{t("storeSetup.profileValidation")}</p>
          )}
          {saveSettings.isError && (
            <p role="alert" className="text-sm text-destructive">{t("storeSetup.saveError")}</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => setStep(1)} disabled={isPending}>
              {t("storeSetup.back")}
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? t("storeSetup.saving") : t("storeSetup.saveContinue")}
            </Button>
          </div>
        </form>
      )}

      {step === 3 && (
        <div className="space-y-5 rounded-md border border-border bg-card p-5">
          <div>
            <h2 className="font-display text-xl">{t("storeSetup.productTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("storeSetup.productDescription")}</p>
          </div>
          {productsQuery.isError ? (
            <QueryErrorState onRetry={() => void productsQuery.refetch()} />
          ) : productsQuery.isLoading ? (
            <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
          ) : hasProducts ? (
            <p role="status" className="text-sm text-green-700 dark:text-green-400">
              {t("storeSetup.productReady")}
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">{t("storeSetup.productNeeded")}</p>
              <Button type="button" variant="outline" onClick={onOpenProducts}>
                {t("storeSetup.openProducts")}
              </Button>
            </div>
          )}
          {completeSetup.isError && (
            <p role="alert" className="text-sm text-destructive">{t("storeSetup.completeError")}</p>
          )}
          {settings.setupCompletedAt ? (
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              {t("storeSetup.editSettings")}
            </Button>
          ) : (
            <div className="flex flex-wrap gap-3">
              <Button type="button" variant="outline" onClick={() => setStep(2)}>
                {t("storeSetup.back")}
              </Button>
              <Button
                type="button"
                onClick={finishSetup}
                disabled={!hasProducts || isPending || productsQuery.isError}
              >
                {completeSetup.isPending ? t("storeSetup.finishing") : t("storeSetup.finish")}
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
