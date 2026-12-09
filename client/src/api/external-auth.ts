import { api } from "@shared/routes";
import { apiFetchJson } from "./http";

export { fetchLinkedIdentities } from "@/modules/identity/infrastructure/identity.api";

export type ExternalProvider = "google" | "github" | "telegram";

export async function fetchExternalProviders(): Promise<ExternalProvider[]> {
  const data = await apiFetchJson(
    api.auth.externalProviders.path,
    api.auth.externalProviders.responses[200],
  );
  return data.providers;
}
