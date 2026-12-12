import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import express from "express";
import test, { type TestContext } from "node:test";
import { errorHandler } from "../../../middleware/errorHandler";
import type { SiteContentService } from "../application/site-content.service";
import { createAdminSitePagesRouter, createPublicSitePagesRouter } from "./site-content.router";

const page = {
  id: 1,
  slug: "shipping",
  publishedAt: null,
  translations: {
    uz: { title: "", content: "", imageUrl: "", seoTitle: "", seoDescription: "" },
    ru: { title: "", content: "", imageUrl: "", seoTitle: "", seoDescription: "" },
    en: { title: "Shipping", content: "Details", imageUrl: "", seoTitle: "", seoDescription: "" },
  },
};

async function createHarness(t: TestContext) {
  let requiredPermission = "";
  const service: SiteContentService = {
    async listPages() { return [page]; },
    async createPage(input) { return { ...page, slug: input.slug }; },
    async updatePage(id, input) { return { ...page, id, slug: input.slug }; },
    async deletePage() {},
    async getPublishedPage(slug, locale) {
      return {
        slug,
        locale,
        title: "Shipping",
        content: "Details",
        imageUrl: null,
        seoTitle: null,
        seoDescription: null,
      };
    },
  };
  const app = express();
  app.use(express.json());
  app.use("/api/pages", createPublicSitePagesRouter(service));
  app.use("/api/admin", createAdminSitePagesRouter(service, (permission) => {
    requiredPermission = permission;
    return (_req, _res, next) => next();
  }));
  app.use(errorHandler);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  return { url: `http://127.0.0.1:${address.port}`, getPermission: () => requiredPermission };
}

test("public site page route validates the slug and serves the requested locale", async (t) => {
  const { url } = await createHarness(t);
  const response = await fetch(`${url}/api/pages/shipping?locale=ru`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    slug: "shipping",
    locale: "ru",
    title: "Shipping",
    content: "Details",
    imageUrl: null,
    seoTitle: null,
    seoDescription: null,
  });
  assert.equal((await fetch(`${url}/api/pages/not_valid!`)).status, 400);
});

test("admin site page routes require settings permission and return page records", async (t) => {
  const { url, getPermission } = await createHarness(t);
  const list = await fetch(`${url}/api/admin/pages`);
  assert.equal(getPermission(), "store.settings.manage");
  assert.equal(list.status, 200);
  assert.equal((await list.json())[0].slug, "shipping");

  const created = await fetch(`${url}/api/admin/pages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      slug: "returns",
      translations: { uz: {}, ru: {}, en: {} },
    }),
  });
  assert.equal(created.status, 201);
  assert.equal((await created.json()).slug, "returns");
});
