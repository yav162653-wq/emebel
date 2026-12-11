export interface StoredProductImage {
  storageKey: string | null;
  sourceUrl: string | null;
}

export interface StoredProductImageWithOrder extends StoredProductImage {
  id: number;
  altText: string;
  position: number;
}

export function resolveProductImageUrl(
  image: StoredProductImage,
  publicBaseUrl?: string,
): string {
  if (image.sourceUrl !== null) return image.sourceUrl;
  if (image.storageKey === null) {
    throw new Error("Stored product image must have either a storage key or source URL");
  }
  if (!publicBaseUrl) {
    throw new Error("PRODUCT_MEDIA_BASE_URL is required for managed product images");
  }
  const base = publicBaseUrl.replace(/\/+$/, "");
  const path = image.storageKey.split("/").map(encodeURIComponent).join("/");
  return `${base}/${path}`;
}

export function mapStoredProductImages(
  images: StoredProductImageWithOrder[],
  publicBaseUrl?: string,
) {
  return images.map(({ id, storageKey, sourceUrl, altText, position }) => ({
    id,
    url: resolveProductImageUrl({ storageKey, sourceUrl }, publicBaseUrl),
    altText,
    position,
  }));
}
