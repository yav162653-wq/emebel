import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
  S3ServiceException,
  type HeadObjectCommandOutput,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ValidationError } from "../../../utils/errors";
import { matchesProductImageSignature } from "./image-signature";
import type {
  ProductMediaDeliveryMode,
  ProductMediaStorage,
  ProductMediaUploadPolicy,
} from "../domain/product-media.entity";
import { isFinalProductImageKey } from "../domain/product-media.entity";
import { resolveProductImageUrl } from "./product-image-url";

export interface S3ProductMediaStorageOptions {
  bucket: string;
  region: string;
  publicBaseUrl: string;
  deliveryMode: ProductMediaDeliveryMode;
}

const PRODUCT_IMAGE_READ_URL_TTL_SECONDS = 300;

export class S3ProductMediaStorage implements ProductMediaStorage {
  private readonly client: S3Client;

  constructor(
    private readonly options: S3ProductMediaStorageOptions,
    client?: S3Client,
  ) {
    this.client = client ?? new S3Client({ region: options.region });
  }

  async createUploadPolicy({
    storageKey,
    contentType,
    contentLength,
  }: {
    storageKey: string;
    contentType: string;
    contentLength: number;
  }): Promise<ProductMediaUploadPolicy> {
    const policy = await createPresignedPost(this.client, {
      Bucket: this.options.bucket,
      Key: storageKey,
      Expires: 600,
      Fields: { "Content-Type": contentType },
      Conditions: [
        ["content-length-range", contentLength, contentLength],
        ["eq", "$Content-Type", contentType],
      ],
    });
    return { url: policy.url, fields: policy.fields };
  }

  async createReadUrl(storageKey: string): Promise<string> {
    if (!isFinalProductImageKey(storageKey)) {
      throw new ValidationError("Only finalized product images can be read");
    }
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.options.bucket,
        Key: storageKey,
      }),
      { expiresIn: PRODUCT_IMAGE_READ_URL_TTL_SECONDS },
    );
  }

  async verifyUpload({
    storageKey,
    contentType,
    contentLength,
  }: {
    storageKey: string;
    contentType: string;
    contentLength: number;
  }): Promise<void> {
    let result: HeadObjectCommandOutput;
    try {
      result = await this.client.send(new HeadObjectCommand({
        Bucket: this.options.bucket,
        Key: storageKey,
      }));
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) {
        throw new ValidationError("Uploaded image was not found");
      }
      throw error;
    }
    if (result.ContentLength !== contentLength || result.ContentType !== contentType) {
      throw new ValidationError("Uploaded image does not match the declared type and size");
    }
    const object = await this.client.send(new GetObjectCommand({
      Bucket: this.options.bucket,
      Key: storageKey,
      Range: "bytes=0-31",
    }));
    if (!object.Body) throw new ValidationError("Uploaded image content is empty");
    const signature = await object.Body.transformToByteArray();
    if (!matchesProductImageSignature(contentType, signature)) {
      throw new ValidationError("Uploaded file contents do not match the declared image type");
    }
  }

  async promoteUpload({
    sourceKey,
    destinationKey,
    contentType,
  }: {
    sourceKey: string;
    destinationKey: string;
    contentType: string;
  }): Promise<void> {
    await this.client.send(new CopyObjectCommand({
      Bucket: this.options.bucket,
      Key: destinationKey,
      CopySource: `${this.options.bucket}/${sourceKey.split("/").map(encodeURIComponent).join("/")}`,
      MetadataDirective: "REPLACE",
      ContentType: contentType,
    }));
  }

  async deleteObject(storageKey: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({
      Bucket: this.options.bucket,
      Key: storageKey,
    }));
  }

  publicUrl(storageKey: string): string {
    return resolveProductImageUrl(
      { storageKey, sourceUrl: null },
      this.options.publicBaseUrl,
      this.options.deliveryMode,
    );
  }
}
