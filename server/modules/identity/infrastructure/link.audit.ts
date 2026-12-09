import type { Prisma } from "@prisma/client";

type IdentityAuditClient = Pick<Prisma.TransactionClient, "identityAuditLog">;

type IdentityLinkAuditInput = {
  actorId: number;
  action: "IdentityLinkRequested" | "IdentityLinkFailed";
  ip?: string | null;
  provider?: "telegram_otp" | "sms_otp";
  stage?: "request" | "verify";
  errorCode?: string;
  linkRequestId?: string;
};

export async function writeIdentityLinkAudit(
  client: IdentityAuditClient,
  input: IdentityLinkAuditInput,
): Promise<void> {
  const after: Prisma.InputJsonObject = {
    ...(input.provider ? { provider: input.provider } : {}),
    ...(input.stage ? { stage: input.stage } : {}),
    ...(input.errorCode ? { errorCode: input.errorCode } : {}),
    ...(input.linkRequestId ? { linkRequestId: input.linkRequestId } : {}),
  };
  await client.identityAuditLog.create({
    data: {
      actorId: input.actorId,
      action: input.action,
      ip: input.ip ?? null,
      after,
    },
  });
}
