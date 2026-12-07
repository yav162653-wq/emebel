import type { UserRole } from "../../../../lib/api-zod/src";

export interface PermissionLookup {
  findPermissionsForRole(role: UserRole): Promise<string[]>;
}

export interface PermissionResolver {
  resolve(role: UserRole): Promise<string[]>;
  invalidate(role?: UserRole): void;
}

export function createPermissionResolver(
  repository: PermissionLookup,
  ttlMs = 5 * 60 * 1000,
  now: () => number = Date.now,
): PermissionResolver {
  const cache = new Map<UserRole, { permissions: string[]; expiresAt: number }>();

  return {
    async resolve(role) {
      const cached = cache.get(role);
      if (cached && cached.expiresAt > now()) return [...cached.permissions];

      const permissions = await repository.findPermissionsForRole(role);
      cache.set(role, { permissions: [...permissions], expiresAt: now() + ttlMs });
      return [...permissions];
    },
    invalidate(role) {
      if (role) {
        cache.delete(role);
        return;
      }
      cache.clear();
    },
  };
}
