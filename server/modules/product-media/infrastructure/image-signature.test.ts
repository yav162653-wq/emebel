import assert from "node:assert/strict";
import test from "node:test";
import { matchesProductImageSignature } from "./image-signature";

test("product image signature validation accepts supported image headers", () => {
  assert.equal(matchesProductImageSignature("image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff])), true);
  assert.equal(matchesProductImageSignature(
    "image/png",
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  ), true);
  assert.equal(matchesProductImageSignature(
    "image/webp",
    Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
  ), true);
  assert.equal(matchesProductImageSignature(
    "image/avif",
    Uint8Array.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66]),
  ), true);
});

test("product image signature validation rejects mismatched and unsupported types", () => {
  assert.equal(matchesProductImageSignature("image/jpeg", Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), false);
  assert.equal(matchesProductImageSignature("image/webp", Uint8Array.from([0x52, 0x49, 0x46, 0x46])), false);
  assert.equal(matchesProductImageSignature("image/svg+xml", new Uint8Array()), false);
});
