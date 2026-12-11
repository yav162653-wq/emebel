import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import { useToast } from "@/hooks/use-toast";
import { useLocation } from "wouter";
import {
  fetchCurrentUser,
  login,
  logout,
  register,
  requestMagicLink,
  verifyTelegramOtp,
} from "@/api/auth";
import { syncWishlist } from "@/api/wishlist";
import { useWishlistStore } from "@/modules/furniture/store/furniture-store";
import { useTranslation } from "react-i18next";

export function useAuth() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const { data: user, isLoading, isError } = useQuery({
    queryKey: [api.auth.me.path],
    queryFn: fetchCurrentUser,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  /** After login, merge any guest localStorage wishlist items into the DB */
  async function syncLocalWishlist() {
    const localIds = useWishlistStore.getState().items;
    if (localIds.length === 0) return;
    try {
      await syncWishlist(localIds);
      useWishlistStore.getState().clear();
      queryClient.invalidateQueries({ queryKey: ["/api/wishlist"] });
    } catch {
      // non-critical — guest items remain in localStorage
    }
  }

  const loginMutation = useMutation({
    mutationFn: login,
    onSuccess: async (data) => {
      queryClient.setQueryData([api.auth.me.path], data);
      await syncLocalWishlist();
      toast({ title: t("auth.welcomeBackToast"), description: t("auth.loggedInAs", { name: data.name }) });
      setLocation("/shop");
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: t("auth.loginFailed"), description: error.message });
    },
  });

  const registerMutation = useMutation({
    mutationFn: register,
    onSuccess: async (data) => {
      queryClient.setQueryData([api.auth.me.path], data);
      await syncLocalWishlist();
      toast({ title: t("auth.accountCreated"), description: t("auth.welcomeToStore") });
      setLocation("/shop");
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: t("auth.registrationFailed"), description: error.message });
    },
  });

  const logoutMutation = useMutation({
    mutationFn: logout,
    onSuccess: () => {
      queryClient.setQueryData([api.auth.me.path], null);
      queryClient.clear();
      setLocation("/");
      toast({ description: t("auth.loggedOut") });
    },
  });

  const magicLinkMutation = useMutation({
    mutationFn: requestMagicLink,
    onSuccess: (data) => {
      toast({ title: t("auth.checkYourEmail"), description: t("auth.magicLinkSent") });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: t("auth.magicLinkFailed"), description: error.message });
    },
  });

  const otpLoginMutation = useMutation({
    mutationFn: async (input: Parameters<typeof verifyTelegramOtp>[0]) => {
      await verifyTelegramOtp(input);
      const sessionUser = await fetchCurrentUser();
      if (!sessionUser) {
        throw new Error("OTP verification succeeded without an authenticated session");
      }
      return sessionUser;
    },
    onSuccess: async (data) => {
      queryClient.setQueryData([api.auth.me.path], data);
      await syncLocalWishlist();
      setLocation("/admin");
    },
  });

  return {
    user,
    isLoading,
    isError,
    isAuthenticated: !!user,
    login:        loginMutation.mutate,
    isLoggingIn:  loginMutation.isPending,
    register:     registerMutation.mutate,
    isRegistering: registerMutation.isPending,
    logout:       logoutMutation.mutate,
    requestMagicLink: magicLinkMutation.mutate,
    isRequestingMagicLink: magicLinkMutation.isPending,
    verifyOtp: otpLoginMutation.mutateAsync,
    isVerifyingOtp: otpLoginMutation.isPending,
  };
}
