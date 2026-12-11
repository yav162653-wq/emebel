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

export interface ProductMediaStorage {
  createUploadPolicy(input: {
    storageKey: string;
    contentType: string;
    contentLength: number;
  }): Promise<ProductMediaUploadPolicy>;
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
