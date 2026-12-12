import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { usePageTitle } from "@/hooks/use-page-title";
import { Button } from "@/components/ui/button";
import { LinkedAccountsSection } from "@/modules/identity/ui/LinkedAccountsSection";
import { IdentityRecoverySection } from "@/modules/identity/ui/IdentityRecoverySection";
import { StoreBrandName } from "@/shared/components/StoreBrandName";

export default function SecuritySettingsPage() {
  const { t } = useTranslation();
  usePageTitle(t("account.securitySettings"));

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b bg-background/80">
        <div className="container flex h-16 items-center justify-between">
          <Link href="/account" className="text-sm text-muted-foreground hover:text-foreground">
            {t("account.backToAccount")}
          </Link>
          <span className="font-display text-xl font-bold tracking-tighter"><StoreBrandName /></span>
          <span className="w-24" aria-hidden="true" />
        </div>
      </header>
      <div className="container mx-auto max-w-3xl space-y-8 py-10">
        <div>
          <h1 className="text-2xl font-semibold">{t("account.securitySettings")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("account.securitySettingsDescription")}
          </p>
        </div>
        <LinkedAccountsSection />
        <IdentityRecoverySection />
        <Button asChild variant="outline">
          <Link href="/account">{t("account.backToAccount")}</Link>
        </Button>
      </div>
    </main>
  );
}
