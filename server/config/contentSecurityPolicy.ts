export function createCspDirectives(isProduction: boolean, imageCdnOrigins: readonly string[]) {
  return {
    defaultSrc: ["'self'"],
    scriptSrc: isProduction ? ["'self'"] : ["'self'", "'unsafe-inline'"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    imgSrc: ["'self'", "data:", "https://images.unsplash.com", ...imageCdnOrigins],
    fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
    connectSrc: isProduction ? ["'self'"] : ["'self'", "ws:", "wss:"],
    frameSrc: ["'none'"],
    objectSrc: ["'none'"],
  };
}
