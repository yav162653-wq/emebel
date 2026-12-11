export function createS3BucketOrigin(bucket: string, region: string): string {
  return new URL(`https://${bucket}.s3.${region}.amazonaws.com`).origin;
}

export function createCspDirectives(
  isProduction: boolean,
  imageCdnOrigins: readonly string[],
  connectOrigins: readonly string[] = [],
) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: isProduction ? ["'self'"] : ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    imgSrc: ["'self'", "data:", "https://images.unsplash.com", ...imageCdnOrigins],
    fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
    connectSrc: [
      ...(isProduction ? ["'self'"] : ["'self'", "ws:", "wss:"]),
      ...connectOrigins,
    ],
    frameSrc: ["'none'"],
    objectSrc: ["'none'"],
  };
}
