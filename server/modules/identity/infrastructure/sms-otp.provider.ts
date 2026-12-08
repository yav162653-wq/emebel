import { DomainError } from "../../../../packages/kernel/src";
import type { OtpProvider } from "../domain/otp";

export class SmsOtpProvider implements OtpProvider {
  readonly channel = "sms_otp" as const;

  async send(_input: { destination: string; code: string }): Promise<void> {
    throw new DomainError("OTP_PROVIDER_NOT_IMPLEMENTED", "SMS OTP delivery is not configured");
  }
}
