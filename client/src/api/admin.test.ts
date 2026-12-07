import { afterEach, describe, expect, it, vi } from "vitest";
import { createAdminProduct } from "./admin";

function response(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as Response;
}

describe("createAdminProduct", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts validated product data with a CSRF token and parses the response", async () => {
    const product = {
      id: 8,
      name: "Test Product",
      description: "Test description",
      price: 10000,
      category: "Seating",
      image: "https://example.com/image.jpg",
      stock: 10,
      material: "Premium Grade",
      warranty: "Lifetime",
      origin: "Studio Crafted",
      assembly: "White Glove",
      colors: [],
    };
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response({ token: "session-csrf-token" }))
      .mockResolvedValueOnce(response(product, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createAdminProduct({
      name: "Test Product",
      description: "Test description",
      priceCents: 10000,
      category: "Seating",
      image: "https://example.com/image.jpg",
      stock: 10,
    })).resolves.toEqual(product);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/admin/products");
    const request = fetchMock.mock.calls[1]?.[1];
    expect(request?.method).toBe("POST");
    expect(new Headers(request?.headers).get("X-CSRF-Token"))
      .toBe("session-csrf-token");
    expect(JSON.parse(String(request?.body))).toEqual({
      name: "Test Product",
      description: "Test description",
      priceCents: 10000,
      category: "Seating",
      image: "https://example.com/image.jpg",
      stock: 10,
    });
  });
});
