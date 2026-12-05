import type { RequestHandler } from "express";

const HEALTH_PATHS = new Set(["/api/health", "/api/ready"]);

export function createShutdownGuard(
  isShuttingDown: () => boolean,
): RequestHandler {
  return (req, res, next) => {
    const requestPath = req.path.replace(/\/+$/, "") || "/";
    if (!isShuttingDown() || HEALTH_PATHS.has(requestPath)) {
      return next();
    }

    res.setHeader("Connection", "close");
    return res.status(503).json({ status: "shutting_down" });
  };
}
