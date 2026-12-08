import type { Prisma } from "@prisma/client";
import { db } from "../../../db/client";
import { adminRoleSchema, type AdminRole } from "../../../../lib/api-zod/src";
import type { AdminStaff, CreateStaffRecord, StaffMutationContext } from "../domain/staff.entity";
import { LastActiveAdminError } from "../domain/staff.errors";
import type { StaffRepository } from "../domain/staff.repository";

const staffSelect = {
  id: true,
  username: true,
  email: true,
  name: true,
  role: true,
  isActive: true,
  createdAt: true,
} as const;

function mapStaff(record: {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
}): AdminStaff {
  return {
    ...record,
    role: adminRoleSchema.parse(record.role),
  };
}

function snapshot(staff: AdminStaff) {
  return {
    id: staff.id,
    username: staff.username,
    email: staff.email,
    name: staff.name,
    role: staff.role,
    isActive: staff.isActive,
    createdAt: staff.createdAt.toISOString(),
  };
}

async function lockActiveAdmins(tx: Prisma.TransactionClient) {
  return tx.$queryRaw<Array<{ id: number }>>`
    SELECT "id"
    FROM "users"
    WHERE "role" = ${"admin"}::"Role" AND "isActive" = true
    FOR UPDATE
  `;
}

export class PrismaAdminStaffRepository implements StaffRepository {
  async findStaff() {
    const records = await db.user.findMany({
      where: { role: { not: "user" } },
      select: staffSelect,
      orderBy: { createdAt: "desc" },
    });
    return records.map(mapStaff);
  }

  async createStaff(input: CreateStaffRecord, context: StaffMutationContext) {
    return db.$transaction(async (tx) => {
      const { passwordHash, ...staffData } = input;
      const created = await tx.user.create({
        data: staffData,
        select: staffSelect,
      });
      await tx.identity.create({
        data: {
          userId: created.id,
          provider: "local",
          providerUserId: input.username,
          credential: { create: { passwordHash } },
        },
      });

      const staff = mapStaff(created);
      await tx.staffAuditLog.create({
        data: {
          actorId: context.actorId,
          action: "staff.created",
          targetId: staff.id,
          after: snapshot(staff),
          ...(context.ip ? { ip: context.ip } : {}),
        },
      });
      return staff;
    });
  }

  async updateStaffRole(id: number, role: AdminRole, context: StaffMutationContext) {
    return db.$transaction(async (tx) => {
      const activeAdmins = await lockActiveAdmins(tx);
      const current = await tx.user.findUnique({
        where: { id },
        select: staffSelect,
      });
      if (!current || current.role === "user") return null;

      const before = mapStaff(current);
      if (before.isActive && before.role === "admin" && role !== "admin" && activeAdmins.length <= 1) {
        throw new LastActiveAdminError();
      }

      const updated = await tx.user.update({
        where: { id },
        data: { role },
        select: staffSelect,
      });
      const after = mapStaff(updated);
      await tx.staffAuditLog.create({
        data: {
          actorId: context.actorId,
          action: "staff.role.updated",
          targetId: id,
          before: snapshot(before),
          after: snapshot(after),
          ...(context.ip ? { ip: context.ip } : {}),
        },
      });
      return after;
    }, { isolationLevel: "Serializable" });
  }

  async deactivateStaff(id: number, context: StaffMutationContext) {
    return db.$transaction(async (tx) => {
      const activeAdmins = await lockActiveAdmins(tx);
      const current = await tx.user.findUnique({
        where: { id },
        select: staffSelect,
      });
      if (!current || current.role === "user") return null;

      const before = mapStaff(current);
      if (before.isActive && before.role === "admin" && activeAdmins.length <= 1) {
        throw new LastActiveAdminError();
      }

      const after = before.isActive
        ? mapStaff(await tx.user.update({
            where: { id },
            data: { isActive: false },
            select: staffSelect,
          }))
        : before;
      const now = new Date();
      await tx.authSession.updateMany({
        where: { identity: { userId: id }, revokedAt: null },
        data: { revokedAt: now },
      });
      if (before.isActive) {
        await tx.staffAuditLog.create({
          data: {
            actorId: context.actorId,
            action: "staff.deactivated",
            targetId: id,
            before: snapshot(before),
            after: snapshot(after),
            ...(context.ip ? { ip: context.ip } : {}),
          },
        });
      }
      return after;
    }, { isolationLevel: "Serializable" });
  }
}
