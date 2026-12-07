import type { Request, RequestHandler, Response } from "express";
import type { ZodType } from "zod";

type RequestSource = "body" | "params" | "query";
type ParsedRequests = Partial<Record<RequestSource, unknown>>;

export function validateRequest<T>(source: RequestSource, schema: ZodType<T>): RequestHandler {
  return (req: Request, res: Response, next) => {
    try {
      const parsed = schema.parse(req[source]);
      const current = (res.locals["validatedRequests"] ?? {}) as ParsedRequests;
      res.locals["validatedRequests"] = { ...current, [source]: parsed };
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function getValidatedRequest<T>(res: Response, source: RequestSource): T {
  const parsed = (res.locals["validatedRequests"] as ParsedRequests | undefined)?.[source];
  if (parsed === undefined) {
    throw new Error(`Validated request data for ${source} is missing`);
  }
  return parsed as T;
}
