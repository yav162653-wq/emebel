import type { AdminRole } from "../../../../lib/api-zod/src";
import type { AdminStaff, CreateStaffRecord, StaffMutationContext } from "./staff.entity";

export interface StaffRepository {
  findStaff(): Promise<AdminStaff[]>;
  createStaff(input: CreateStaffRecord, context: StaffMutationContext): Promise<AdminStaff>;
  updateStaffRole(
    id: number,
    role: AdminRole,
    context: StaffMutationContext,
  ): Promise<AdminStaff | null>;
  deactivateStaff(id: number, context: StaffMutationContext): Promise<AdminStaff | null>;
}
