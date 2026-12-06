import { createStatsService } from "./application/stats.service";
import { PrismaStatsRepository } from "./infrastructure/prisma-stats.repository";
import { createStatsRouter } from "./presentation/stats.router";

export const statsService = createStatsService(new PrismaStatsRepository());

export const statsRouter = createStatsRouter(statsService);

export default statsRouter;
