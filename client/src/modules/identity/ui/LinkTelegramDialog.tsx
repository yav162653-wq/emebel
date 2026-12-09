import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { getOtpResendCooldownSeconds } from "../config";
import { useIdentityLinkActions } from "../application/use-identities";
import { getIdentityLinkErrorKey } from "../application/identity-link-errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface LinkTelegramDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLinked: () => void;
}

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  const remainder = (seconds % 60).toString().padStart(2, "0");
  return `${minutes}:${remainder}`;
}

export function LinkTelegramDialog({
  open,
  onOpenChange,
  onLinked,
}: LinkTelegramDialogProps) {
  const { t } = useTranslation();
  const { requestLink, verifyLink } = useIdentityLinkActions();
  const [destination, setDestination] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [resendAt, setResendAt] = useState<number | null>(null);
  const [code, setCode] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);
  const generation = useRef(0);

  const expiresIn = expiresAt === null
    ? 0
    : Math.max(0, Math.ceil((expiresAt - now) / 1000));
  const resendIn = resendAt === null
    ? 0
    : Math.max(0, Math.ceil((resendAt - now) / 1000));

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  useEffect(() => {
    if (challengeId) codeInputRef.current?.focus();
  }, [challengeId]);

  function reset(): void {
    generation.current += 1;
    setDestination("");
    setChallengeId(null);
    setLinkToken(null);
    setExpiresAt(null);
    setResendAt(null);
    setCode("");
    setErrorKey(null);
    requestLink.reset();
    verifyLink.reset();
  }

  function handleOpenChange(nextOpen: boolean): void {
    if (!nextOpen) reset();
    onOpenChange(nextOpen);
  }

  async function sendCode(): Promise<void> {
    if (!destination.trim() || resendIn > 0) return;
    const requestGeneration = generation.current;
    setErrorKey(null);
    try {
      const request = await requestLink.mutateAsync(destination.trim());
      if (requestGeneration !== generation.current) return;
      const expiry = Date.parse(request.expiresAt);
      if (!Number.isFinite(expiry)) throw new Error("Invalid identity link expiry");
      const sentAt = Date.now();
      setChallengeId(request.challengeId);
      setLinkToken(request.linkToken);
      setExpiresAt(expiry);
      setResendAt(sentAt + getOtpResendCooldownSeconds() * 1000);
      setCode("");
      setNow(sentAt);
    } catch (requestError) {
      if (requestGeneration === generation.current) {
        setErrorKey(getIdentityLinkErrorKey(requestError));
      }
    }
  }

  function handleRequestSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void sendCode();
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!challengeId || !linkToken || expiresIn === 0 || code.length !== 6) return;
    setErrorKey(null);
    try {
      await verifyLink.mutateAsync({
        challengeId,
        linkToken,
        code,
        destination: destination.trim(),
      });
      reset();
      onOpenChange(false);
      onLinked();
    } catch (verifyError) {
      setErrorKey(getIdentityLinkErrorKey(verifyError));
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("account.linkTelegramTitle")}</DialogTitle>
          <DialogDescription>{t("account.linkTelegramDescription")}</DialogDescription>
        </DialogHeader>

        {!challengeId ? (
          <form onSubmit={handleRequestSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="identity-link-chat-id" className="text-sm font-medium">
                {t("account.telegramChatId")}
              </label>
              <Input
                id="identity-link-chat-id"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                aria-describedby="identity-link-chat-id-hint"
                required
                minLength={3}
                maxLength={254}
              />
              <p id="identity-link-chat-id-hint" className="text-sm text-muted-foreground">
                {t("account.telegramChatIdHint")}
              </p>
            </div>
            {errorKey && <p role="alert" className="text-sm text-destructive">{t(`account.${errorKey}`)}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={!destination.trim() || requestLink.isPending}
                aria-busy={requestLink.isPending}
              >
                {requestLink.isPending ? t("common.loading") : t("account.sendLinkCode")}
              </Button>
            </div>
          </form>
        ) : (
          <form onSubmit={verifyCode} className="space-y-4">
            <p role="status" className="text-sm text-muted-foreground">
              {t("account.telegramLinkCodeSent")}
            </p>
            <div className="space-y-2">
              <label htmlFor="identity-link-code" className="text-sm font-medium">
                {t("account.verificationCode")}
              </label>
              <Input
                ref={codeInputRef}
                id="identity-link-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                aria-describedby="identity-link-code-timer"
                required
              />
            </div>
            <p id="identity-link-code-timer" aria-live="polite" className="text-sm text-muted-foreground">
              {expiresIn > 0
                ? t("account.identityLinkExpiresIn", { time: formatDuration(expiresIn) })
                : t("account.identityLinkExpired")}
            </p>
            {errorKey && <p role="alert" className="text-sm text-destructive">{t(`account.${errorKey}`)}</p>}
            <div className="flex flex-wrap justify-between gap-2">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {t("common.cancel")}
              </Button>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { void sendCode(); }}
                  disabled={resendIn > 0 || requestLink.isPending}
                  aria-busy={requestLink.isPending}
                >
                  {resendIn > 0
                    ? t("account.identityLinkResendIn", { time: formatDuration(resendIn) })
                    : t("account.resendLinkCode")}
                </Button>
                <Button
                  type="submit"
                  disabled={code.length !== 6 || expiresIn === 0 || verifyLink.isPending}
                  aria-busy={verifyLink.isPending}
                >
                  {verifyLink.isPending ? t("common.loading") : t("account.confirmIdentityLink")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
