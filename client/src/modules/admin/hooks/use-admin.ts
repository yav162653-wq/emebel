import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  createAdminProduct,
  fetchAdminCustomers,
  fetchAdminStats,
  fetchAdminUsers,
  updateAdminProduct,
  type AdminStats,
} from "@/api/admin";
import type { AdminCustomerListResponse } from "@shared/routes";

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

export function useAdminProductUpdate() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      id,
      stock,
      price,
    }: { id: number; stock?: number; price?: number }) =>
      updateAdminProduct(id, { stock, price }),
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
