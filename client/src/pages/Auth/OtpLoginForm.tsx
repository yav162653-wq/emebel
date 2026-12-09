import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import type { OtpVerifyRequest } from "@shared/routes";
import { requestTelegramOtp } from "@/api/auth";
import { ApiResponseError } from "@/api/http";
import { Input } from "@/components/ui/input";
import { PremiumButton } from "@/shared/components/PremiumButton";

interface OtpChallengeState {
  id: string;
  expiresAt: number;
  resendAt: number;
}

interface OtpLoginFormProps {
  verifyOtp: (input: OtpVerifyRequest) => Promise<unknown>;
  isVerifying: boolean;
  onUsePassword: () => void;
}

function getResendCooldownSeconds(): number {
  const configured = Number(import.meta.env.VITE_AUTH_OTP_RESEND_COOLDOWN_SECONDS);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 60;
}

const resendCooldownSeconds = getResendCooldownSeconds();

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${remainingSeconds}`;
}

function getErrorKey(error: unknown, phase: "request" | "verify"): string {
  if (!(error instanceof ApiResponseError)) {
    return phase === "request" ? "auth.otpRequestFailed" : "auth.otpVerifyFailed";
  }
  if (error.status === 429 || error.code === "OTP_RATE_LIMITED") {
    return "auth.otpTooManyRequests";
  }
  if (error.code === "LOGIN_FEATURE_DISABLED") {
    return "auth.otpLoginDisabled";
  }
  if (error.status === 501) {
    return "auth.otpProviderUnavailable";
  }
  if (phase === "verify" && error.code === "OTP_NAME_REQUIRED") {
    return "auth.otpNameRequired";
  }
  if (phase === "verify" && (error.status === 401 || error.code === "OTP_INVALID")) {
    return "auth.otpInvalidOrExpired";
  }
  return phase === "request" ? "auth.otpRequestFailed" : "auth.otpVerifyFailed";
}

export function OtpLoginForm({
  verifyOtp,
  isVerifying,
  onUsePassword,
}: OtpLoginFormProps) {
  const { t } = useTranslation();
  const codeInput = useRef<HTMLInputElement>(null);
  const [destination, setDestination] = useState("");
  const [challenge, setChallenge] = useState<OtpChallengeState | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [needsName, setNeedsName] = useState(false);
  const [isRequesting, setIsRequesting] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [noticeKey, setNoticeKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const expiresInSeconds = challenge
    ? Math.max(0, Math.ceil((challenge.expiresAt - now) / 1000))
    : 0;
  const resendInSeconds = challenge
    ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000))
    : 0;
  const isExpired = Boolean(challenge && expiresInSeconds === 0);
  const challengeId = challenge?.id;

  useEffect(() => {
    if (!challengeId) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [challengeId]);

  useEffect(() => {
    if (challengeId) codeInput.current?.focus();
  }, [challengeId]);

  async function sendCode(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (isRequesting || !destination.trim()) return;

    setErrorKey(null);
    setNoticeKey(null);
    setIsRequesting(true);
    try {
      const result = await requestTelegramOtp(destination.trim());
      const sentAt = Date.now();
      const expiresAt = Date.parse(result.expiresAt);
      if (!Number.isFinite(expiresAt)) {
        throw new Error("OTP response contained an invalid expiry time");
      }
      setChallenge({
        id: result.challengeId,
        expiresAt,
        resendAt: sentAt + resendCooldownSeconds * 1000,
      });
      setCode("");
      setName("");
      setNeedsName(false);
      setNow(sentAt);
      setNoticeKey("auth.otpCodeSent");
    } catch (error) {
      setErrorKey(getErrorKey(error, "request"));
    } finally {
      setIsRequesting(false);
    }
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || isExpired || code.length !== 6 || (needsName && !name.trim())) return;

    setErrorKey(null);
    setNoticeKey(null);
    try {
      await verifyOtp({
        challengeId: challenge.id,
        code,
        destination: destination.trim(),
        ...(needsName ? { name: name.trim() } : {}),
      });
      setChallenge(null);
      setCode("");
      setName("");
      setNeedsName(false);
      setDestination("");
    } catch (error) {
      if (error instanceof ApiResponseError && error.code === "OTP_NAME_REQUIRED") {
        setNeedsName(true);
      }
      setErrorKey(getErrorKey(error, "verify"));
    }
  }

  function resetChallenge() {
    setChallenge(null);
    setCode("");
    setName("");
    setNeedsName(false);
    setErrorKey(null);
    setNoticeKey(null);
  }

  return (
    <section className="space-y-5" aria-labelledby="telegram-otp-title">
      <h2 id="telegram-otp-title" className="font-display text-xl font-semibold">
        {t("auth.telegramLogin")}
      </h2>
      <form onSubmit={sendCode} className="space-y-4">
        <div className="space-y-2">
          <label htmlFor="otp-destination" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("auth.otpDestinationLabel")}
          </label>
          <Input
            id="otp-destination"
            autoComplete="username"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            placeholder={t("auth.otpDestinationPlaceholder")}
            disabled={Boolean(challenge) || isRequesting}
            aria-describedby="otp-destination-help"
            className="h-12 bg-secondary/30 border-border focus:border-primary/50 focus:ring-0 rounded-sm"
          />
          <p id="otp-destination-help" className="text-xs text-muted-foreground">
            {t("auth.otpDestinationHelp")}
          </p>
        </div>
        {!challenge && (
          <PremiumButton
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isRequesting}
            disabled={!destination.trim()}
          >
            {t("auth.otpSendCode")}
          </PremiumButton>
        )}
      </form>

      {challenge && (
        <form onSubmit={verifyCode} className="space-y-4">
          {noticeKey && (
            <p role="status" className="text-sm text-muted-foreground">
              {t(noticeKey)}
            </p>
          )}
          <div
            role="timer"
            aria-label={t("auth.otpExpiresIn", { time: formatTime(expiresInSeconds) })}
            className="text-sm text-muted-foreground"
          >
            {t("auth.otpExpiresIn", { time: formatTime(expiresInSeconds) })}
          </div>
          {isExpired && (
            <p className="text-sm text-destructive" role="status">
              {t("auth.otpCodeExpired")}
            </p>
          )}
          <div className="space-y-2">
            <label htmlFor="otp-code" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("auth.otpCodeLabel")}
            </label>
            <Input
              ref={codeInput}
              id="otp-code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{6}"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={t("auth.otpCodePlaceholder")}
              disabled={isRequesting || isVerifying}
              aria-invalid={Boolean(errorKey)}
              aria-describedby={errorKey ? "otp-error" : undefined}
              className="h-12 bg-secondary/30 border-border focus:border-primary/50 focus:ring-0 rounded-sm tracking-[0.4em]"
            />
          </div>
          {needsName && (
            <div className="space-y-2">
              <label htmlFor="otp-name" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t("auth.otpDisplayName")}
              </label>
              <Input
                id="otp-name"
                autoComplete="name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={isVerifying}
                className="h-12 bg-secondary/30 border-border focus:border-primary/50 focus:ring-0 rounded-sm"
              />
            </div>
          )}
          {errorKey && (
            <p id="otp-error" className="text-sm text-destructive" role="alert">
              {t(errorKey)}
            </p>
          )}
          <PremiumButton
            type="submit"
            className="w-full"
            size="lg"
            isLoading={isVerifying}
            disabled={
              isRequesting
              || isExpired
              || code.length !== 6
              || (needsName && !name.trim())
            }
          >
            {t("auth.otpVerify")}
          </PremiumButton>
          <div className="flex flex-col gap-2 sm:flex-row">
            <PremiumButton
              type="button"
              variant="outline"
              className="w-full"
              isLoading={isRequesting}
              disabled={isRequesting || isVerifying || resendInSeconds > 0}
              onClick={() => void sendCode()}
            >
              {resendInSeconds > 0
                ? t("auth.otpResendIn", { seconds: resendInSeconds })
                : t("auth.otpResend")}
            </PremiumButton>
            <PremiumButton
              type="button"
              variant="ghost"
              className="w-full"
              disabled={isRequesting || isVerifying}
              onClick={resetChallenge}
            >
              {t("auth.otpChangeDestination")}
            </PremiumButton>
          </div>
        </form>
      )}

      {errorKey && !challenge && (
        <p id="otp-error" className="text-sm text-destructive" role="alert">
          {t(errorKey)}
        </p>
      )}
      <button
        type="button"
        onClick={onUsePassword}
        className="w-full text-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        {t("auth.usePassword")}
      </button>
    </section>
  );
}
