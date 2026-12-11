import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAdminProduct,
  fetchAdminInventory,
  fetchAdminLowStock,
  fetchAdminOutOfStock,
} from "./admin";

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
      price: 100,
      currency: "USD",
      category: "Seating",
      image: "https://example.com/image.jpg",
      stock: 10,
      material: "Premium Grade",
      materials: ["Premium Grade"],
      warranty: "Lifetime",
      origin: "Studio Crafted",
      assembly: "White Glove",
      colors: [],
      images: [{
        id: 1,
        url: "https://example.com/image.jpg",
        altText: "Test Product",
        position: 0,
      }],
    };
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response({ token: "session-csrf-token" }))
      .mockResolvedValueOnce(response(product, 201));
    vi.stubGlobal("fetch", fetchMock);

    await expect(createAdminProduct({
      name: "Test Product",
      description: "Test description",
      price: 100,
      currency: "USD",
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
      price: 100,
      currency: "USD",
      category: "Seating",
      image: "https://example.com/image.jpg",
      stock: 10,
    });
  });

  describe("admin inventory API", () => {
    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("fetches and validates all inventory endpoint responses", async () => {
      const inventory = [{ id: 8, name: "Chair", stock: 2, priceCents: 12500, currency: "USD" }];
      const lowStock = [{ ...inventory[0], threshold: 5 }];
      const outOfStock = [{ id: 9, name: "Lamp", priceCents: 5000, currency: "USD" }];
      const fetchMock = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(response(inventory))
        .mockResolvedValueOnce(response(lowStock))
        .mockResolvedValueOnce(response(outOfStock));
      vi.stubGlobal("fetch", fetchMock);

      await expect(fetchAdminInventory()).resolves.toEqual(inventory);
      await expect(fetchAdminLowStock()).resolves.toEqual(lowStock);
      await expect(fetchAdminOutOfStock()).resolves.toEqual(outOfStock);

      expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
        "/api/admin/inventory",
        "/api/admin/inventory/low-stock",
        "/api/admin/inventory/out-of-stock",
      ]);
    });
  });
});
