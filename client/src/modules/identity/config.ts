export function getOtpResendCooldownSeconds(): number {
  const configured = Number(import.meta.env.VITE_AUTH_OTP_RESEND_COOLDOWN_SECONDS);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 60;
}
