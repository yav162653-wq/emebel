import type { OtpChannel, OtpProvider } from "../domain/otp";

export class DevelopmentOtpProvider implements OtpProvider {
  constructor(readonly channel: OtpChannel) {}

  async send(_input: { destination: string; code: string }): Promise<void> {}
}
