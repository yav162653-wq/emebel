import assert from "node:assert/strict";
import test from "node:test";
import type { ReviewRepository } from "../domain/review.repository";
import { createReviewsService } from "./reviews.service";

const review = {
  id: 8,
  productId: 7,
  userId: 42,
  rating: 5,
  body: "Excellent",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  user: { id: 42, name: "Member", username: "member" },
};

function createRepository(
  overrides: Partial<ReviewRepository> = {},
): ReviewRepository {
  return {
    async getLatest() {
      return [];
    },
    async getByProduct(productId, query) {
      return {
        items: [],
        total: 0,
        page: query.page,
        pageSize: query.pageSize,
      };
    },
    async getSummary() {
      return { count: 0, average: null };
    },
    async getMyReview() {
      return null;
    },
    async upsert() {
      return review;
    },
    async remove() {},
    ...overrides,
  };
}

test("review summary rounds to one decimal and defaults an empty average to zero", async () => {
  const service = createReviewsService({
    repository: createRepository({
      async getSummary() {
        return { count: 3, average: 4.26 };
      },
    }),
  });
  const emptyService = createReviewsService({
    repository: createRepository(),
  });

  assert.deepEqual(await service.getSummary(7), { count: 3, average: 4.3 });
  assert.deepEqual(await emptyService.getSummary(7), { count: 0, average: 0 });
});

test("review upsert forwards optional body and update timestamp", async () => {
  let captured: {
    userId: number;
    productId: number;
    rating: number;
    body: string | undefined;
    updatedAt: Date;
  } | undefined;
  const service = createReviewsService({
    repository: createRepository({
      async upsert(userId, productId, rating, body, updatedAt) {
        captured = { userId, productId, rating, body, updatedAt };
        return review;
      },
    }),
  });

  await service.upsert(42, 7, 4);

  assert.deepEqual(captured, {
    userId: 42,
    productId: 7,
    rating: 4,
    body: undefined,
    updatedAt: captured?.updatedAt,
  });
  assert.ok(captured?.updatedAt instanceof Date);
});

test("review deletion always returns success after user-scoped repository removal", async () => {
  let captured: { userId: number; productId: number } | undefined;
  const service = createReviewsService({
    repository: createRepository({
      async remove(userId, productId) {
        captured = { userId, productId };
      },
    }),
  });

  assert.deepEqual(await service.remove(42, 7), { ok: true });
  assert.deepEqual(captured, { userId: 42, productId: 7 });
});
