import { DomainError, systemClock, type Clock } from "../../../../packages/kernel/src";
import type {
  AuthSessionInput,
  IdentitySessionRepository,
  IdentitySessionView,
} from "../domain/identity-session";

export class IdentitySessionService {
  constructor(
    private readonly repository: IdentitySessionRepository,
    private readonly clock: Clock = systemClock,
  ) {}

  create(input: AuthSessionInput): Promise<{ id: string }> {
    return this.repository.create(input);
  }

  list(userId: number): Promise<IdentitySessionView[]> {
    return this.repository.listForUser(userId);
  }

  async revokeSession(userId: number, sessionId: string): Promise<void> {
    const revoked = await this.repository.revokeById(userId, sessionId, this.clock.now());
    if (!revoked) throw new DomainError("SESSION_NOT_FOUND", "Session not found");
  }

  revokeIdentitySessions(userId: number, identityId: number): Promise<number> {
    return this.repository.revokeForIdentity(userId, identityId, this.clock.now());
  }

  revokeAllSessions(userId: number): Promise<number> {
    return this.repository.revokeForUser(userId, this.clock.now());
  }

  revokeCurrentSession(sessionId: string): Promise<void> {
    return this.repository.revokeByIdDirect(sessionId, this.clock.now());
  }
}
