import { useTranslation } from "react-i18next";
import { PremiumButton } from "@/shared/components/PremiumButton";
import { ExternalAuthButtons } from "@/shared/components/ExternalAuthButtons";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Link } from "wouter";

export interface AccountSettingsTabProps {
  name: string;
  fullName: string;
  username: string;
  email: string;
  emailVerified: boolean;
  isSaving: boolean;
  isSendingVerification: boolean;
  isChangingPassword: boolean;
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  onNameChange: (name: string) => void;
  onEmailChange: (email: string) => void;
  onSave: () => void;
  onSendVerification: () => void;
  onCurrentPasswordChange: (password: string) => void;
  onNewPasswordChange: (password: string) => void;
  onConfirmPasswordChange: (password: string) => void;
  onChangePassword: () => void;
}

export function AccountSettingsTab({
  name,
  fullName,
  username,
  email,
  emailVerified,
  isSaving,
  isSendingVerification,
  isChangingPassword,
  currentPassword,
  newPassword,
  confirmPassword,
  onNameChange,
  onEmailChange,
  onSave,
  onSendVerification,
  onCurrentPasswordChange,
  onNewPasswordChange,
  onConfirmPasswordChange,
  onChangePassword,
}: AccountSettingsTabProps) {
  const { t } = useTranslation();
  const passwordsMatch = newPassword === confirmPassword;

  return (
    <>
      <div className="space-y-4">
        <h3 className="font-semibold text-foreground">{t("account.profile")}</h3>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("account.fullName")}</label>
            <Input
              className="mt-1.5 h-11 bg-secondary/30"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              data-testid="input-profile-name"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t("account.username")}</label>
            <Input
              className="mt-1.5 h-11 bg-secondary/30 opacity-60 cursor-not-allowed"
              value={username}
              disabled
            />
          </div>
        </div>
        <PremiumButton
          size="sm"
          isLoading={isSaving}
          onClick={onSave}
          data-testid="button-save-profile"
          disabled={name === fullName || !name.trim()}
        >
          {t("account.saveChanges")}
        </PremiumButton>
      </div>
      <Separator />
      <div className="space-y-2">
        <h3 className="font-semibold text-foreground">{t("account.securitySettings")}</h3>
        <p className="text-sm text-muted-foreground">
          {t("account.securitySettingsDescription")}
        </p>
        <Link
          href="/settings/security"
          className="inline-flex text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {t("account.manageLinkedAccounts")}
        </Link>
      </div>
      <Separator />
      <ExternalAuthButtons mode="link" />
      <Separator />
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">{t("account.changePassword")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{t("account.passwordRequirements")}</p>
        </div>
        <Input
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => onCurrentPasswordChange(event.target.value)}
          placeholder={t("account.currentPassword")}
          aria-label={t("account.currentPassword")}
          data-testid="input-current-password"
        />
        <Input
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(event) => onNewPasswordChange(event.target.value)}
          placeholder={t("account.newPassword")}
          aria-label={t("account.newPassword")}
          data-testid="input-new-password"
        />
        <Input
          type="password"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(event) => onConfirmPasswordChange(event.target.value)}
          placeholder={t("account.confirmNewPassword")}
          aria-label={t("account.confirmNewPassword")}
          data-testid="input-confirm-new-password"
        />
        {confirmPassword && !passwordsMatch && (
          <p className="text-sm text-destructive" role="alert">{t("account.passwordMismatch")}</p>
        )}
        <PremiumButton
          size="sm"
          isLoading={isChangingPassword}
          onClick={onChangePassword}
          disabled={
            !currentPassword
            || newPassword.length < 8
            || !confirmPassword
            || !passwordsMatch
          }
          data-testid="button-change-password"
        >
          {t("account.updatePassword")}
        </PremiumButton>
      </div>
      <Separator />
      <div className="space-y-4">
        <div>
          <h3 className="font-semibold text-foreground">{t("account.signInEmail")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {emailVerified
              ? t("account.emailVerified")
              : t("account.emailNotVerified")}
          </p>
        </div>
        <Input
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => onEmailChange(event.target.value)}
          placeholder={t("account.emailPlaceholder")}
          className="h-11 bg-secondary/30"
          data-testid="input-account-email"
        />
        <PremiumButton
          size="sm"
          variant="outline"
          isLoading={isSendingVerification}
          disabled={!email.trim()}
          onClick={onSendVerification}
          data-testid="button-verify-account-email"
        >
          {t("account.sendVerification")}
        </PremiumButton>
      </div>
      <Separator />
      <div className="space-y-4">
        <h3 className="font-semibold text-foreground">{t("account.overview")}</h3>
        <div className="space-y-3">
          {[
            { label: t("account.orderConfirmationEmails"), checked: true },
            { label: t("account.newArrivalsNewsletter"), checked: false },
            { label: t("account.exclusiveMemberOffers"), checked: true },
          ].map((pref) => (
            <label key={pref.label} className="flex items-center gap-3 cursor-pointer group">
              <input
                type="checkbox"
                defaultChecked={pref.checked}
                className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span className="text-sm text-foreground group-hover:text-accent transition-colors">{pref.label}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}
