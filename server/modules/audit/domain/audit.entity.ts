import type { OrderStatus } from "../../../../lib/api-zod/src";

export type AuditEvent =
  | {
      event: "admin.product.created";
      actorId: number;
      requestId?: string;
      productId: number;
    }
  | {
      event: "admin.product.updated";
      actorId: number;
      requestId?: string;
      productId: number;
      changedFields: string[];
      changes: Record<string, { before: unknown; after: unknown }>;
    }
  | {
      event: "admin.product.image.upload.started";
      actorId: number;
      requestId?: string;
      productId: number;
      uploadId: number;
      contentType: string;
      contentLength: number;
    }
  | {
      event: "admin.product.archived";
      actorId: number;
      requestId?: string;
      productId: number;
    }
  | {
      event: "admin.order.status.updated";
      actorId: number;
      requestId?: string;
      orderId: number;
      status: OrderStatus;
    }
  | {
      event: "shopify.catalog.sync.started";
      operationId: string;
    }
  | {
      event: "shopify.catalog.sync.succeeded";
      operationId: string;
      productCount: number;
    }
  | {
      event: "shopify.catalog.sync.failed";
      operationId: string;
      productCount?: number;
      errorCode: string;
    };
