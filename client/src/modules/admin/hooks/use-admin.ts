import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  createAdminProduct,
  archiveAdminProduct,
  createAdminStaff,
  deactivateAdminStaff,
  fetchAdminRoles,
  fetchAdminStaff,
  fetchAdminCustomers,
  fetchPermissions,
  fetchRolePermissions,
  fetchAdminStats,
  fetchAdminUsers,
  updateAdminProduct,
  updateAdminStaffRole,
  updateRolePermissions,
  type AdminStats,
} from "@/api/admin";
import type {
  AdminCustomerListResponse,
  AdminRole,
  AdminStaffCreate,
} from "@shared/routes";

export function useAdminStats() {
  return useQuery<AdminStats>({
    queryKey: ["/api/admin/stats"],
    queryFn: fetchAdminStats,
  });
}

export function useAdminUsers(page: number, pageSize = 25) {
  return useQuery({
    queryKey: ["/api/admin/users", { page, pageSize }],
    queryFn: () => fetchAdminUsers({ page, pageSize }),
  });
}

export function useAdminCustomers(page: number, pageSize: number, search: string) {
  return useQuery<AdminCustomerListResponse>({
    queryKey: ["/api/admin/customers", { page, pageSize, search }],
    queryFn: () => fetchAdminCustomers({
      page,
      pageSize,
      ...(search ? { search } : {}),
    }),
  });
}

export function useAdminStaff() {
  return useQuery({
    queryKey: ["/api/admin/staff"],
    queryFn: fetchAdminStaff,
  });
}

export function useAdminRoles() {
  return useQuery({
    queryKey: ["/api/rbac/roles"],
    queryFn: fetchAdminRoles,
  });
}

export function useAdminPermissions() {
  return useQuery({
    queryKey: ["/api/rbac/permissions"],
    queryFn: fetchPermissions,
  });
}

export function useRolePermissions(role: AdminRole) {
  return useQuery({
    queryKey: ["/api/rbac/roles", role, "permissions"],
    queryFn: () => fetchRolePermissions(role),
  });
}

export function useCreateAdminStaff() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminStaffCreate) => createAdminStaff(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff"] });
      toast({ title: "Staff account created" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "Could not create staff account", description: error.message });
    },
  });
}

export function useUpdateAdminStaffRole() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, role }: { id: number; role: AdminRole }) =>
      updateAdminStaffRole(id, role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff"] });
      toast({ title: "Staff role updated" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "Could not update staff role", description: error.message });
    },
  });
}

export function useDeactivateAdminStaff() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deactivateAdminStaff(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/staff"] });
      toast({ title: "Staff account deactivated" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "Could not deactivate staff account", description: error.message });
    },
  });
}

export function useUpdateRolePermissions() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ role, permissions }: { role: AdminRole; permissions: string[] }) =>
      updateRolePermissions(role, permissions),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["/api/rbac/roles", result.role, "permissions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Role permissions saved" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: "Could not save permissions", description: error.message });
    },
  });
}

export function useAdminProductUpdate() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      stock,
      price,
      currency,
    }: { id: number; stock?: number; price?: number; currency?: string }) =>
      updateAdminProduct(id, { stock, price, currency }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/low-stock"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/out-of-stock"] });
      toast({ title: "Product updated", description: "Changes saved successfully." });
    },
    onError: () => {
      toast({ variant: "destructive", title: "Error", description: "Could not update product." });
    },
  });
}

export function useAdminProductCreate() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createAdminProduct,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/low-stock"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/out-of-stock"] });
      toast({ title: "Product created", description: "Product was added to the catalog." });
    },
    onError: () => {
      toast({ variant: "destructive", title: "Error", description: "Could not create product." });
    },
  });
}

export function useAdminProductArchive() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: archiveAdminProduct,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/low-stock"] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/inventory/out-of-stock"] });
      toast({ title: "Product deleted", description: "The product was removed from the catalog." });
    },
    onError: (error: Error) => {
      toast({
        variant: "destructive",
        title: "Could not delete product",
        description: error.message,
      });
    },
  });
}
