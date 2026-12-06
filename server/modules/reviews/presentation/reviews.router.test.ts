import assert from "node:assert/strict";
import test from "node:test";
import { startHttpTestServer } from "../../../test-utils/http";
import { createReviewsRouter, type ReviewsRouterService } from "./reviews.router";

const review = {
  id: 8,
  productId: 7,
  userId: 4,
  rating: 5,
  body: "Excellent",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  user: { id: 4, name: "Member", username: "member" },
};

function createService() {
  const calls: Array<{ productId: number; page: number; pageSize: number }> = [];
  const submissions: Array<{
    userId: number;
    productId: number;
    rating: number;
    body: string | undefined;
  }> = [];
  const removals: Array<{ userId: number; productId: number }> = [];
  const service: ReviewsRouterService = {
    async getLatest() {
      return [];
    },
    async getByProduct(productId, query) {
      calls.push({ productId, page: query.page, pageSize: query.pageSize });
      return {
        items: [review],
        total: 14,
        page: query.page,
        pageSize: query.pageSize,
      };
    },
    async getSummary() {
      return { count: 0, average: 0 };
    },
    async getMyReview() {
      return null;
    },
    async upsert(userId, productId, rating, body) {
      submissions.push({ userId, productId, rating, body });
      return { ...review, userId, productId, rating, body: body ?? null };
    },
    async remove(userId, productId) {
      removals.push({ userId, productId });
      return { ok: true };
    },
  };
  return { service, calls, submissions, removals };
}

test("review route returns a bounded page and passes parsed pagination to the service", async (t) => {
  const { service, calls } = createService();
  const baseUrl = await startHttpTestServer(t, createReviewsRouter(service), {
    mountPath: "/api/reviews",
  });

  const response = await fetch(
    `${baseUrl}/api/reviews/7?page=2&pageSize=5`,
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    items: [{
      ...review,
      createdAt: review.createdAt.toISOString(),
    }],
    total: 14,
    page: 2,
    pageSize: 5,
  });
  assert.deepEqual(calls, [{ productId: 7, page: 2, pageSize: 5 }]);
});

test("review route rejects an invalid page size before querying", async (t) => {
  const { service, calls } = createService();
  const baseUrl = await startHttpTestServer(t, createReviewsRouter(service), {
    mountPath: "/api/reviews",
  });

  const response = await fetch(`${baseUrl}/api/reviews/7?pageSize=51`);
  assert.equal(response.status, 400);
  assert.deepEqual(calls, []);
});

test("review mine, submit, and delete routes require authentication", async (t) => {
  const { service, submissions, removals } = createService();
  const baseUrl = await startHttpTestServer(t, createReviewsRouter(service), {
    mountPath: "/api/reviews",
  });

  const mine = await fetch(`${baseUrl}/api/reviews/7/mine`);
  const submitted = await fetch(`${baseUrl}/api/reviews/7`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rating: 5 }),
  });
  const removed = await fetch(`${baseUrl}/api/reviews/7`, { method: "DELETE" });

  assert.equal(mine.status, 401);
  assert.equal(submitted.status, 401);
  assert.equal(removed.status, 401);
  assert.deepEqual(submissions, []);
  assert.deepEqual(removals, []);
});

test("review submit preserves 201 response date serialization and delete success shape", async (t) => {
  const { service, submissions, removals } = createService();
  const baseUrl = await startHttpTestServer(t, createReviewsRouter(service), {
    mountPath: "/api/reviews",
    userId: 42,
  });

  const submitted = await fetch(`${baseUrl}/api/reviews/7`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ rating: 4 }),
  });
  assert.equal(submitted.status, 201);
  const submittedReview = await submitted.json();
  assert.equal(submittedReview.rating, 4);
  assert.equal(submittedReview.body, null);
  assert.equal(submittedReview.createdAt, review.createdAt.toISOString());
  assert.deepEqual(submissions, [{
    userId: 42,
    productId: 7,
    rating: 4,
    body: undefined,
  }]);

  const removed = await fetch(`${baseUrl}/api/reviews/7`, { method: "DELETE" });
  assert.equal(removed.status, 200);
  assert.deepEqual(await removed.json(), { ok: true });
  assert.deepEqual(removals, [{ userId: 42, productId: 7 }]);
});
