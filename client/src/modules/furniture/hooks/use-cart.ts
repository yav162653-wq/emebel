import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { useAuth } from "@/hooks/use-auth";
import {
  addCartItem,
  fetchCart,
  removeCartItem,
  updateCartItem,
} from "@/api/cart";
import { useToast } from "@/hooks/use-toast";
import { useTranslation } from "react-i18next";

export function useCart() {
  const { isAuthenticated } = useAuth();
  const { toast } = useToast();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = [api.cart.list.path];

  const { data: items = [], isLoading, isError, refetch } = useQuery({
    queryKey,
    queryFn: fetchCart,
    enabled: isAuthenticated,
  });

  const addToCartMutation = useMutation({
    mutationFn: addCartItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast({ title: t("cart.addedToCart"), description: t("cart.itemAdded") });
    },
    onError: () => {
      toast({ variant: "destructive", title: t("common.error"), description: t("cart.addItemFailed") });
    },
  });

  const updateQuantityMutation = useMutation({
    mutationFn: updateCartItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
    },
    onError: () => {
      toast({ variant: "destructive", title: t("common.error"), description: t("cart.updateQuantityFailed") });
    },
  });

  const removeFromCartMutation = useMutation({
    mutationFn: removeCartItem,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey });
      toast({ description: t("cart.itemRemoved") });
    },
  });

  const currencies = new Set(items.map((item) => item.product.currency));
  const hasMixedCurrencies = currencies.size > 1;
  const currency = hasMixedCurrencies ? undefined : items[0]?.product.currency;
  const total = hasMixedCurrencies
    ? 0
    : items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  return {
    items,
    isLoading,
    isError,
    refetch,
    total,
    currency,
    hasMixedCurrencies,
    addToCart: addToCartMutation.mutate,
    isAdding: addToCartMutation.isPending,
    updateQuantity: updateQuantityMutation.mutate,
    isUpdating: updateQuantityMutation.isPending,
    removeFromCart: removeFromCartMutation.mutate,
    isRemoving: removeFromCartMutation.isPending,
  };
}
