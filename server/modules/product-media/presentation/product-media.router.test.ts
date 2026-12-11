import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import {
  createProductMediaReadRouter,
} from "./product-media.router";

const imageKey = "products/42/01234567-89ab-cdef-0123-456789abcdef.jpg";
const signedUrl = "https://emebel-media.s3.ap-southeast-2.amazonaws.com/products/42/image.jpg?signature=test";

test("product media read route redirects only finalized product images", async (t) => {
  const requestedKeys: string[] = [];
  const router = createProductMediaReadRouter({
    enabled: true,
    storage: {
      async createReadUrl(storageKey) {
        requestedKeys.push(storageKey);
        return signedUrl;
      },
    },
  });
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/product-media" });

  const response = await fetch(`${baseUrl}/api/product-media/${imageKey}`, {
    redirect: "manual",
  });

  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), signedUrl);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(requestedKeys, [imageKey]);
});

test("product media read route rejects upload keys and malformed image paths", async (t) => {
  const requestedKeys: string[] = [];
  const router = createProductMediaReadRouter({
    enabled: true,
    storage: {
      async createReadUrl(storageKey) {
        requestedKeys.push(storageKey);
        return signedUrl;
      },
    },
  });
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/product-media" });

  const invalidProductId = await fetch(
    `${baseUrl}/api/product-media/products/0/01234567-89ab-cdef-0123-456789abcdef.jpg`,
  );
  const invalidFileName = await fetch(
    `${baseUrl}/api/product-media/products/42/not-an-image.jpg`,
  );
  const uploadPath = await fetch(
    `${baseUrl}/api/product-media/uploads/42/01234567-89ab-cdef-0123-456789abcdef.jpg`,
  );

  assert.equal(invalidProductId.status, 404);
  assert.equal(invalidFileName.status, 404);
  assert.equal(uploadPath.status, 404);
  assert.deepEqual(requestedKeys, []);
});

test("product media read route is absent when CloudFront mode is selected", async (t) => {
  const router = createProductMediaReadRouter({ enabled: false });
  const baseUrl = await startHttpTestServer(t, router, { mountPath: "/api/product-media" });

  const response = await fetch(`${baseUrl}/api/product-media/${imageKey}`);

  assert.equal(response.status, 404);
});
