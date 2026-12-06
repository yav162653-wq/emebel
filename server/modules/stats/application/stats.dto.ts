import type { z } from "zod";
import { publicStatsResponseSchema } from "../../../../lib/api-zod/src";

export type PublicStatsResponseDto = z.infer<typeof publicStatsResponseSchema>;
