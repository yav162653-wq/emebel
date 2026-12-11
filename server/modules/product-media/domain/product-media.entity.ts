export interface ProductImageUploadIntent {
  id: number;
  productId: number;
  storageKey: string;
  contentType: string;
  contentLength: number;
  expiresAt: Date;
  consumedAt: Date | null;
}

export interface ProductImageUploadCreate {
  productId: number;
  storageKey: string;
  contentType: string;
  contentLength: number;
  expiresAt: Date;
}

export interface ProductImageCleanupTask {
  id: number;
  productId: number;
  storageKey: string;
  attemptCount: number;
}

export interface ProductMediaRepository {
  findCleanupTasks(now: Date, limit: number): Promise<ProductImageCleanupTask[]>;
  completeCleanupTask(id: number): Promise<void>;
  retryCleanupTask(id: number, input: { nextAttemptAt: Date; errorCode: string }): Promise<void>;
}

export interface ProductMediaUploadPolicy {
  url: string;
  fields: Record<string, string>;
}

export type ProductMediaDeliveryMode = "cloudfront" | "s3-presigned";

export interface ProductMediaStorage {
  createUploadPolicy(input: {
    storageKey: string;
    contentType: string;
    contentLength: number;
  }): Promise<ProductMediaUploadPolicy>;
  createReadUrl(storageKey: string): Promise<string>;
  verifyUpload(input: {
    storageKey: string;
    contentType: string;
    contentLength: number;
  }): Promise<void>;
  promoteUpload(input: {
    sourceKey: string;
    destinationKey: string;
    contentType: string;
  }): Promise<void>;
  deleteObject(storageKey: string): Promise<void>;
  publicUrl(storageKey: string): string;
}

export function getFinalProductImageKey(uploadKey: string): string {
  if (!uploadKey.startsWith("uploads/")) {
    throw new Error("Product image upload key is outside the uploads prefix");
  }
  return uploadKey.replace(/^uploads\//, "products/");
}

export function isFinalProductImageKey(storageKey: string): boolean {
  return /^products\/[1-9]\d*\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|webp|avif)$/i
    .test(storageKey);
}
