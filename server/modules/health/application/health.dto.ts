import type { z } from "zod";
import {
  healthResponseSchema,
  readyResponseSchema,
} from "../../../../lib/api-zod/src";

export type HealthResponseDto = z.infer<typeof healthResponseSchema>;
export type ReadinessResponseDto = z.infer<typeof readyResponseSchema>;
