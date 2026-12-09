import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getIdentityRecoveryErrorKey } from "../application/identity-recovery-errors";
import {
  fetchIdentityRecoveryConfig,
  requestIdentityRecovery,
  verifyIdentityRecovery,
} from "../infrastructure/identity-recovery.api";

interface RecoveryChallenge {
  id: string;
  expiresAt: number;
}

function formatRemaining(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

export function IdentityRecoverySection() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const configQuery = useQuery({
    queryKey: ["identity-recovery-config"],
    queryFn: fetchIdentityRecoveryConfig,
    staleTime: 60_000,
  });
  const [destination, setDestination] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<RecoveryChallenge | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!challenge && !cooldownUntil) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challenge, cooldownUntil]);

  if (user?.role !== "admin") return null;

  const config = configQuery.data;
  const secondsRemaining = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000))
    : 0;
  const cooldownRemaining = cooldownUntil
    ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000))
    : 0;

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!config?.enabled || cooldownRemaining > 0) return;
    setBusy(true);
    setErrorKey(null);
    setSuccess(false);
    try {
      const result = await requestIdentityRecovery({ currentPassword, destination });
      setChallenge({ id: result.challengeId, expiresAt: new Date(result.expiresAt).getTime() });
      setCode("");
      setCurrentPassword("");
      setCooldownUntil(Date.now() + config.resendCooldownSeconds * 1000);
      setNow(Date.now());
    } catch (error) {
      setErrorKey(getIdentityRecoveryErrorKey(error));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || secondsRemaining === 0 || !/^\d{6}$/.test(code)) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await verifyIdentityRecovery({ challengeId: challenge.id, code });
      setChallenge(null);
      setCode("");
      setDestination("");
      setCurrentPassword("");
      setCooldownUntil(null);
      setSuccess(true);
    } catch (error) {
      setErrorKey(getIdentityRecoveryErrorKey(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="identity-recovery-heading" className="space-y-5 rounded-lg border p-5">
      <div>
        <h2 id="identity-recovery-heading" className="text-lg font-semibold">
          {t("account.identityRecovery")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("account.identityRecoveryDescription")}
        </p>
      </div>

      {configQuery.isLoading ? (
        <p role="status" className="text-sm text-muted-foreground">{t("common.loading")}</p>
      ) : configQuery.isError ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">{t("account.recoveryError")}</p>
          <Button type="button" variant="outline" onClick={() => { void configQuery.refetch(); }}>
            {t("common.retry")}
          </Button>
        </div>
      ) : !config?.enabled ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("account.recoveryDisabled")}
        </p>
      ) : (
        <>
          <form onSubmit={(event) => { void sendCode(event); }} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="identity-recovery-destination">{t("account.recoveryChatId")}</Label>
              <Input
                id="identity-recovery-destination"
                required
                autoComplete="off"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                aria-describedby="identity-recovery-destination-help"
              />
              <p id="identity-recovery-destination-help" className="text-xs text-muted-foreground">
                {t("account.recoveryChatIdHelp")}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="identity-recovery-password">{t("account.recoveryCurrentPassword")}</Label>
              <Input
                id="identity-recovery-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              disabled={busy || cooldownRemaining > 0}
              aria-busy={busy}
            >
              {busy
                ? t("common.loading")
                : challenge
                  ? t("account.recoveryResendCode")
                  : t("account.recoverySendCode")}
            </Button>
            {cooldownRemaining > 0 && (
              <p role="status" className="text-sm text-muted-foreground">
                {t("account.recoveryCooldown", { time: formatRemaining(cooldownRemaining) })}
              </p>
            )}
          </form>

          {challenge && (
            <form onSubmit={(event) => { void confirmCode(event); }} className="space-y-4">
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                {secondsRemaining > 0
                  ? t("account.recoveryExpiresIn", { time: formatRemaining(secondsRemaining) })
                  : t("account.recoveryExpired")}
              </p>
              <div className="space-y-2">
                <Label htmlFor="identity-recovery-code">{t("account.recoveryCode")}</Label>
                <Input
                  id="identity-recovery-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  aria-describedby="identity-recovery-code-help"
                />
                <p id="identity-recovery-code-help" className="text-xs text-muted-foreground">
                  {t("account.recoveryCodeHelp", { attempts: config.maxAttempts })}
                </p>
              </div>
              <Button
                type="submit"
                disabled={busy || secondsRemaining === 0 || code.length !== 6}
                aria-busy={busy}
              >
                {busy ? t("common.loading") : t("account.recoveryVerify")}
              </Button>
            </form>
          )}
        </>
      )}

      {errorKey && (
        <p role="alert" className="text-sm text-destructive">
          {t(`account.${errorKey}`)}
        </p>
      )}
      {success && (
        <p role="status" className="text-sm text-green-700">
          {t("account.recoverySuccess")}
        </p>
      )}
    </section>
  );
}
