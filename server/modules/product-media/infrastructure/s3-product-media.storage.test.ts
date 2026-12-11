import assert from "node:assert/strict";
import test from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import { S3ProductMediaStorage } from "./s3-product-media.storage";

test("S3 read URLs are short-lived and limited to finalized product image keys", async (t) => {
  const client = new S3Client({
    region: "ap-southeast-2",
    credentials: {
      accessKeyId: "test-access-key",
      secretAccessKey: "test-secret-key",
    },
  });
  t.after(() => client.destroy());

  const storage = new S3ProductMediaStorage({
    bucket: "emebel-media-test",
    region: "ap-southeast-2",
    publicBaseUrl: "https://shop.example.com",
    deliveryMode: "s3-presigned",
  }, client);
  const url = new URL(await storage.createReadUrl(
    "products/42/01234567-89ab-cdef-0123-456789abcdef.jpg",
  ));

  assert.equal(url.searchParams.get("X-Amz-Expires"), "300");
  assert.ok(url.searchParams.get("X-Amz-Signature"));
  assert.equal(
    url.pathname,
    "/products/42/01234567-89ab-cdef-0123-456789abcdef.jpg",
  );
  await assert.rejects(
    () => storage.createReadUrl("uploads/42/01234567-89ab-cdef-0123-456789abcdef.jpg"),
    /Only finalized product images can be read/,
  );
});
