import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatDateTime } from "@/lib/intl";
import type { PublicIdentity } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useIdentities, useIdentityLinkActions } from "../application/use-identities";
import { getIdentityLinkErrorKey } from "../application/identity-link-errors";
import { LinkTelegramDialog } from "./LinkTelegramDialog";

function providerLabel(provider: PublicIdentity["provider"], t: (key: string) => string): string {
  const labels: Record<PublicIdentity["provider"], string> = {
    local: "passwordSignIn",
    email: "emailSignIn",
    google: "googleSignIn",
    github: "githubSignIn",
    telegram: "telegramSignIn",
    apple: "appleSignIn",
    telegram_otp: "telegramSignIn",
    sms_otp: "smsSignIn",
  };
  return t(`account.identityProvider.${labels[provider]}`);
}

function identityIdentifier(identity: PublicIdentity): string {
  if (identity.provider === "telegram_otp" || identity.provider === "sms_otp") {
    return `••••${identity.providerId.slice(-4)}`;
  }
  return identity.providerId;
}

export function LinkedAccountsSection() {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const identitiesQuery = useIdentities();
  const { unlink } = useIdentityLinkActions();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedIdentity, setSelectedIdentity] = useState<PublicIdentity | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const identities = identitiesQuery.data ?? [];
  const verifiedCount = identities.filter((identity) => identity.verifiedAt !== null).length;
  const telegramLinked = identities.some((identity) => identity.provider === "telegram_otp");

  async function confirmUnlink(): Promise<void> {
    if (!selectedIdentity) return;
    setErrorKey(null);
    try {
      await unlink.mutateAsync(selectedIdentity.id);
      setSelectedIdentity(null);
      toast({
        title: t("account.identityUnlinkedTitle"),
        description: t("account.identityUnlinkedDescription"),
      });
    } catch (error) {
      setErrorKey(getIdentityLinkErrorKey(error));
    }
  }

  return (
    <section aria-labelledby="linked-accounts-heading" className="space-y-5">
      <div>
        <h2 id="linked-accounts-heading" className="text-lg font-semibold">
          {t("account.linkedAccounts")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("account.linkedAccountsDescription")}
        </p>
      </div>

      {identitiesQuery.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : identitiesQuery.isError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">{t("account.identityLinkError")}</p>
          <Button type="button" variant="outline" onClick={() => { void identitiesQuery.refetch(); }}>
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <ul className="space-y-3">
          {identities.map((identity) => {
            const isLastMethod = identities.length <= 1
              || (identity.verifiedAt !== null && verifiedCount <= 1);
            return (
              <li
                key={identity.id}
                className="flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{providerLabel(identity.provider, t)}</p>
                  <p className="break-all text-sm text-muted-foreground">
                    {identityIdentifier(identity)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {identity.verifiedAt
                      ? t("account.identityVerifiedAt", {
                          date: formatDateTime(identity.verifiedAt),
                        })
                      : t("account.identityVerificationUnavailable")}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isLastMethod || unlink.isPending}
                    onClick={() => { setErrorKey(null); setSelectedIdentity(identity); }}
                    aria-label={t("account.unlinkIdentityNamed", {
                      provider: providerLabel(identity.provider, t),
                    })}
                  >
                    {t("account.unlinkIdentity")}
                  </Button>
                  {isLastMethod && (
                    <span className="text-xs text-muted-foreground">
                      {t("account.identityLastMethod")}
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {errorKey && (
        <p role="alert" className="text-sm text-destructive">
          {t(`account.${errorKey}`)}
        </p>
      )}

      {!identitiesQuery.isLoading && !identitiesQuery.isError && !telegramLinked && (
        <Button type="button" onClick={() => setDialogOpen(true)}>
          {t("account.linkTelegram")}
        </Button>
      )}

      <LinkTelegramDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onLinked={() => toast({
          title: t("account.identityLinkedTitle"),
          description: t("account.identityLinkedDescription"),
        })}
      />

      <AlertDialog
        open={selectedIdentity !== null}
        onOpenChange={(open) => {
          if (!open && !unlink.isPending) setSelectedIdentity(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("account.unlinkIdentityConfirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("account.unlinkIdentityConfirmDescription", {
                provider: selectedIdentity
                  ? providerLabel(selectedIdentity.provider, t)
                  : "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {errorKey && (
            <p role="alert" className="text-sm text-destructive">
              {t(`account.${errorKey}`)}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={unlink.isPending}>
              {t("account.cancel")}
            </AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={unlink.isPending}
              aria-busy={unlink.isPending}
              onClick={() => { void confirmUnlink(); }}
            >
              {unlink.isPending ? t("common.loading") : t("account.unlinkIdentity")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
