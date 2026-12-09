import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@shared/routes";
import { useAuth } from "./use-auth";

const authMocks = vi.hoisted(() => ({
  fetchCurrentUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  register: vi.fn(),
  requestMagicLink: vi.fn(),
  verifyTelegramOtp: vi.fn(),
  syncWishlist: vi.fn(),
  setLocation: vi.fn(),
  toast: vi.fn(),
}));

vi.mock("@/api/auth", () => ({
  fetchCurrentUser: authMocks.fetchCurrentUser,
  login: authMocks.login,
  logout: authMocks.logout,
  register: authMocks.register,
  requestMagicLink: authMocks.requestMagicLink,
  verifyTelegramOtp: authMocks.verifyTelegramOtp,
}));
vi.mock("@/api/wishlist", () => ({ syncWishlist: authMocks.syncWishlist }));
vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: authMocks.toast }),
}));
vi.mock("@/modules/furniture/store/furniture-store", () => ({
  useWishlistStore: {
    getState: () => ({ items: [], clear: vi.fn() }),
  },
}));
vi.mock("wouter", () => ({
  useLocation: () => ["/login", authMocks.setLocation],
}));

const user = {
  id: 1,
  username: null,
  name: "Member",
  email: null,
  emailVerified: false,
  role: "user",
  permissions: [],
  createdAt: "2026-07-14T12:00:00.000Z",
  workspaces: [],
};

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        {children}
      </QueryClientProvider>
    );
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  authMocks.fetchCurrentUser.mockResolvedValue(null);
  authMocks.verifyTelegramOtp.mockResolvedValue(user);
});

afterEach(() => {
  cleanup();
});

describe("useAuth Telegram OTP sign-in", () => {
  it("confirms the session, updates the auth cache, and redirects to admin", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const { result } = renderHook(() => useAuth(), {
      wrapper: createWrapper(queryClient),
    });
    await waitFor(() => {
      expect(authMocks.fetchCurrentUser).toHaveBeenCalled();
    });
    authMocks.fetchCurrentUser.mockClear();
    authMocks.fetchCurrentUser.mockResolvedValue(user);

    await act(async () => {
      await result.current.verifyOtp({
        challengeId: "challenge-1",
        code: "123456",
        destination: "@member",
      });
    });

    expect(authMocks.verifyTelegramOtp).toHaveBeenCalledWith({
      challengeId: "challenge-1",
      code: "123456",
      destination: "@member",
    });
    expect(authMocks.fetchCurrentUser).toHaveBeenCalledOnce();
    expect(queryClient.getQueryData([api.auth.me.path])).toEqual(user);
    expect(authMocks.setLocation).toHaveBeenCalledWith("/admin");
  });
});
