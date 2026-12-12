import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { FooterConfig } from "@shared/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import {
  useAdminStoreSettings,
  useSaveAdminStoreSettings,
} from "@/modules/store-settings/application/use-store-settings";
import { QueryErrorState } from "@/shared/components/QueryErrorState";
import { SitePagesEditor } from "./SitePagesEditor";
import { FooterSettingsSection } from "./FooterSettingsSection";

const EMPTY_FOOTER: FooterConfig = {
  sections: { links: true, contact: true, social: false },
  socialLinks: { instagram: "", telegram: "", facebook: "" },
};

export function SiteContentTab() {
  const { t } = useTranslation();
  const { toast } = useToast();
  const settings = useAdminStoreSettings();
  const saveSettings = useSaveAdminStoreSettings();
  const [brandName, setBrandName] = useState("");
  const [footerConfig, setFooterConfig] = useState<FooterConfig>(EMPTY_FOOTER);

  useEffect(() => {
    if (!settings.data) return;
    setBrandName(settings.data.storeName ?? "");
    setFooterConfig(settings.data.footerConfig ?? EMPTY_FOOTER);
  }, [settings.data]);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const saved = settings.data;
    if (!saved) return;
    saveSettings.mutate({
      baseCurrency: saved.baseCurrency,
      storeName: brandName,
      contactPhone: saved.contactPhone ?? "",
      contactEmail: saved.contactEmail ?? "",
      businessAddress: saved.businessAddress ?? "",
      deliveryInstructions: saved.deliveryInstructions ?? "",
      paymentInstructions: saved.paymentInstructions ?? "",
      footerConfig,
    }, {
      onSuccess: () => toast({ title: t("siteContent.settingsSaved") }),
    });
  }

  if (settings.isLoading) return <p role="status">{t("common.loading")}</p>;
  if (settings.isError || !settings.data) {
    return <QueryErrorState onRetry={() => void settings.refetch()} />;
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-medium">{t("siteContent.heading")}</h1>
        <p className="text-sm text-muted-foreground">{t("siteContent.description")}</p>
      </header>

      <form className="space-y-5 rounded-md border border-border bg-card p-5" onSubmit={save}>
        <div className="space-y-2">
          <Label htmlFor="site-brand-name">{t("siteContent.brandName")}</Label>
          <Input
            id="site-brand-name"
            value={brandName}
            onChange={(event) => setBrandName(event.target.value)}
            maxLength={120}
          />
          <p className="text-sm text-muted-foreground">{t("siteContent.brandFallback")}</p>
        </div>
        <FooterSettingsSection value={footerConfig} onChange={setFooterConfig} />
        {saveSettings.isError && <p role="alert" className="text-sm text-destructive">{t("siteContent.saveError")}</p>}
        <Button type="submit" disabled={saveSettings.isPending}>
          {saveSettings.isPending ? t("common.loading") : t("common.save")}
        </Button>
      </form>

      <SitePagesEditor />
    </div>
  );
}
