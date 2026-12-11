import assert from "node:assert/strict";
import test from "node:test";
import { resolveProductImageUrl } from "./product-image-url";

const storageKey = "products/42/01234567-89ab-cdef-0123-456789abcdef.jpg";

test("managed images keep the CloudFront URL format by default", () => {
  assert.equal(
    resolveProductImageUrl(
      { storageKey, sourceUrl: null },
      "https://images.example.com/",
    ),
    `https://images.example.com/${storageKey}`,
  );
});

test("S3 presigned mode routes managed images through the application", () => {
  assert.equal(
    resolveProductImageUrl(
      { storageKey, sourceUrl: null },
      "https://shop.example.com",
      "s3-presigned",
    ),
    `https://shop.example.com/api/product-media/${storageKey}`,
  );
});

test("legacy source URLs are unchanged in S3 presigned mode", () => {
  assert.equal(
    resolveProductImageUrl(
      { storageKey: null, sourceUrl: "https://legacy.example.com/image.jpg" },
      "https://shop.example.com",
      "s3-presigned",
    ),
    "https://legacy.example.com/image.jpg",
  );
});
