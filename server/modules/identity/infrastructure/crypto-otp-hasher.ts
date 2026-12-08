import { createHmac, timingSafeEqual } from "node:crypto";
import type { OtpSecretHasher } from "../domain/otp";

export class HmacOtpSecretHasher implements OtpSecretHasher {
  constructor(private readonly secret: string) {}

  hash(value: string): string {
    return createHmac("sha256", this.secret).update(value).digest("hex");
  }

  verify(value: string, expectedHash: string): boolean {
    if (!/^[a-f0-9]{64}$/i.test(expectedHash)) return false;
    const actual = Buffer.from(this.hash(value), "hex");
    const expected = Buffer.from(expectedHash, "hex");
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }
}
