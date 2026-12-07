import type { AdminRole, AdminStaffCreate } from "../../../../lib/api-zod/src";

export interface AdminStaff {
  id: number;
  username: string | null;
  email: string | null;
  name: string;
  role: AdminRole;
  isActive: boolean;
  createdAt: Date;
}

export interface CreateStaffRecord extends Omit<AdminStaffCreate, "password"> {
  passwordHash: string;
}

export interface StaffMutationContext {
  actorId: number;
  ip?: string;
}
