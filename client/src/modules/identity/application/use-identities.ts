import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@shared/routes";
import {
  fetchLinkedIdentities,
  requestTelegramIdentityLink,
  unlinkIdentity,
  verifyTelegramIdentityLink,
} from "../infrastructure/identity.api";

const identitiesQueryKey = [api.auth.identities.path] as const;

export function useIdentities() {
  return useQuery({
    queryKey: identitiesQueryKey,
    queryFn: fetchLinkedIdentities,
  });
}

export function useIdentityLinkActions() {
  const queryClient = useQueryClient();
  const requestLink = useMutation({ mutationFn: requestTelegramIdentityLink });
  const verifyLink = useMutation({
    mutationFn: verifyTelegramIdentityLink,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: identitiesQueryKey }),
        queryClient.invalidateQueries({ queryKey: [api.auth.me.path] }),
      ]);
    },
  });
  const unlink = useMutation({
    mutationFn: unlinkIdentity,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: identitiesQueryKey }),
        queryClient.invalidateQueries({ queryKey: [api.auth.me.path] }),
      ]);
    },
  });

  return { requestLink, verifyLink, unlink };
}
